#!/usr/bin/env python3
"""OpenAI-compatible local proxy untuk LLM/embedding Mem0 dengan fallback otomatis.

Dipakai oleh container Mem0 official (provider `openai` + `openai_base_url`) agar
request tidak gagal total ketika satu API key kena limit/429/401 atau satu model
sedang 503 high demand/tidak tersedia (404/timeout). Proxy berjalan di jaringan
internal Docker `mem0_network` dan tidak dipublikasikan ke host/Internet.
"""

from __future__ import annotations

import logging
import math
import os
import queue
import threading
import time
from typing import Any, Callable, Dict, List, Optional, Tuple

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

LOG = logging.getLogger("mem0_llm_proxy")
logging.basicConfig(
    level=os.getenv("MEM0_LLM_PROXY_LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)


def _split_csv(value: str) -> List[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


API_KEYS: List[str] = _split_csv(os.getenv("MEM0_LLM_KEYS", ""))
if not API_KEYS:
    fallback_key = (os.getenv("GOOGLE_API_KEY") or os.getenv("OPENAI_API_KEY") or "").strip()
    if fallback_key:
        API_KEYS = [fallback_key]

BASE_URL: str = (
    os.getenv("MEM0_LLM_BASE_URL") or "https://generativelanguage.googleapis.com/v1beta/openai/"
).rstrip("/")

# Urutan fallback model yang sudah diuji aktif pada 2026-12-18 via endpoint
# OpenAI-compatible Gemini. Model mati (2.5-flash-lite, 2.0-flash, 2.5-pro,
# 4-argon) sudah dikeluarkan.
DEFAULT_CHAT_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash",
]
CHAT_MODELS: List[str] = _split_csv(os.getenv("MEM0_LLM_MODELS", "")) or list(DEFAULT_CHAT_MODELS)
EMBED_MODEL: str = (
    os.getenv("MEM0_LLM_EMBED_MODEL") or "gemini-embedding-001"
).strip()
LOCAL_EMBED_URL: str = (os.getenv("MEM0_LOCAL_EMBED_URL") or "").strip().rstrip("/")
LOCAL_EMBED_MODEL: str = (os.getenv("MEM0_LOCAL_EMBED_MODEL") or "Qwen3-Embedding-0.6B").strip()
LOCAL_EMBED_DIMS: int = int(os.getenv("MEM0_LOCAL_EMBED_DIMS", "768"))
LOCAL_EMBED_MAX_CHARS: int = int(os.getenv("MEM0_LOCAL_EMBED_MAX_CHARS", "2000"))
LOCAL_EMBED_LONG_THRESHOLD: int = int(os.getenv("MEM0_LOCAL_EMBED_LONG_THRESHOLD", "480"))

CHAT_ATTEMPT_TIMEOUT = float(os.getenv("MEM0_LLM_ATTEMPT_TIMEOUT", "50"))
CHAT_TOTAL_DEADLINE = float(os.getenv("MEM0_LLM_TOTAL_DEADLINE", "95"))
EMBED_ATTEMPT_TIMEOUT = float(os.getenv("MEM0_EMBED_ATTEMPT_TIMEOUT", "20"))
EMBED_TOTAL_DEADLINE = float(os.getenv("MEM0_EMBED_TOTAL_DEADLINE", "45"))
KEY_COOLDOWN_SECONDS = float(os.getenv("MEM0_LLM_KEY_COOLDOWN_SECONDS", "45"))
MODEL_COOLDOWN_SECONDS = float(os.getenv("MEM0_LLM_MODEL_COOLDOWN_SECONDS", "30"))

_LOCK = threading.Lock()
_KEY_ROTATION = 0
_KEY_COOLDOWN: Dict[Tuple[int, str], float] = {}
_MODEL_COOLDOWN: Dict[str, float] = {}
_CLIENT = httpx.Client(
    limits=httpx.Limits(max_connections=64, max_keepalive_connections=24),
    follow_redirects=False,
)


class _EmbedJobError(Exception):
    def __init__(self, status_code: int, message: str, error_type: str, log_status: Any) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message
        self.error_type = error_type
        self.log_status = log_status


class _PriorityEmbedQueue:
    """Antrean lokal satu-worker dengan prioritas untuk embedding pendek.

    llama-server pada VPS 4 vCPU memproses request embedding berat secara
    berurutan (satu request sudah memakai semua thread). Tanpa antrean ini,
    embedding pesan mentah yang panjang dari add menumpuk di slot dan membuat
    query search/pendek menunggu belasan detik. Worker tunggal menjaga
    throughput tetap sama, sementara input pendek (search/fakta) selalu
    didahulukan di atas input panjang.
    """

    def __init__(self) -> None:
        self._queue: "queue.PriorityQueue[Tuple[int, int, Dict[str, Any]]]" = queue.PriorityQueue()
        self._seq = 0
        self._lock = threading.Lock()
        self._worker: Optional[threading.Thread] = None

    def _ensure_worker(self) -> None:
        with self._lock:
            if self._worker is None or not self._worker.is_alive():
                self._worker = threading.Thread(
                    target=self._run, name="mem0-local-embed-worker", daemon=True
                )
                self._worker.start()

    def submit(self, priority: int, func: Callable[[], Any]) -> Tuple[Any, float, Dict[str, Any]]:
        self._ensure_worker()
        job: Dict[str, Any] = {
            "event": threading.Event(),
            "func": func,
            "result": None,
            "error": None,
            "submitted_at": time.monotonic(),
            "started_at": 0.0,
        }
        with self._lock:
            seq = self._seq
            self._seq += 1
        self._queue.put((priority, seq, job))
        job["event"].wait()
        if job["error"] is not None:
            raise job["error"]
        meta = {
            "queue_ms": max(0.0, (job["started_at"] - job["submitted_at"]) * 1000.0),
            "run_ms": max(0.0, (time.monotonic() - job["started_at"]) * 1000.0),
        }
        return job["result"], meta["queue_ms"], meta

    def pending(self) -> int:
        return self._queue.qsize()

    def _run(self) -> None:
        while True:
            _, _, job = self._queue.get()
            job["started_at"] = time.monotonic()
            try:
                job["result"] = job["func"]()
            except Exception as exc:  # noqa: BLE001 - diteruskan ke pemanggil
                job["error"] = exc
            finally:
                job["event"].set()
                self._queue.task_done()


_EMBED_QUEUE = _PriorityEmbedQueue()

app = FastAPI(title="Mem0 LLM Fallback Proxy", docs_url=None, redoc_url=None, openapi_url=None)


def _sanitize(text: Any, limit: int = 300) -> str:
    value = str(text or "")
    for index, key in enumerate(API_KEYS):
        if key and key in value:
            value = value.replace(key, f"<key{index}>")
    value = " ".join(value.split())
    return value[:limit]


def _next_rotation() -> int:
    global _KEY_ROTATION
    with _LOCK:
        start = _KEY_ROTATION
        _KEY_ROTATION = (_KEY_ROTATION + 1) % max(len(API_KEYS), 1)
        return start


def _keyed_attempts(scope: str) -> List[int]:
    """Urutan index key dengan rotasi + cooldown. Jika semua cooldown, tetap coba semua."""
    now = time.monotonic()
    total = len(API_KEYS)
    if total == 0:
        return []
    start = _next_rotation()
    order = [(start + offset) % total for offset in range(total)]
    with _LOCK:
        available = [
            idx for idx in order
            if _KEY_COOLDOWN.get((idx, scope), 0.0) <= now
        ]
    return available or order


def _cool_key(index: int, scope: str, seconds: float = KEY_COOLDOWN_SECONDS) -> None:
    with _LOCK:
        _KEY_COOLDOWN[(index, scope)] = time.monotonic() + seconds


def _cool_model(model: str, seconds: float = MODEL_COOLDOWN_SECONDS) -> None:
    with _LOCK:
        _MODEL_COOLDOWN[model] = time.monotonic() + seconds


def _model_chain(requested: str) -> List[str]:
    chain: List[str] = []
    for model in [requested.strip(), *CHAT_MODELS]:
        normalized = model.strip()
        if normalized and normalized not in chain:
            chain.append(normalized)
    now = time.monotonic()
    with _LOCK:
        ready = [m for m in chain if _MODEL_COOLDOWN.get(m, 0.0) <= now]
    return ready or chain


def _upstream_error_summary(status: int, body: bytes) -> str:
    text = body.decode("utf-8", "replace")
    try:
        import json

        parsed = json.loads(text)
        if isinstance(parsed, dict):
            error = parsed.get("error")
            if isinstance(error, dict):
                return _sanitize(error.get("message") or error.get("status") or error)
            if error:
                return _sanitize(error)
            if parsed.get("message"):
                return _sanitize(parsed["message"])
    except Exception:
        pass
    return _sanitize(text or f"HTTP {status}")


def _log_attempt(kind: str, model: str, key_idx: int, attempt: int, status: Any, elapsed: float, note: str = "") -> None:
    LOG.info(
        "attempt kind=%s model=%s key=%d try=%d status=%s elapsed_ms=%.0f %s",
        kind, model, key_idx, attempt, status, elapsed * 1000, note,
    )


def _pass_through(resp: httpx.Response) -> JSONResponse:
    try:
        content = resp.json()
    except ValueError:
        content = {"error": {"message": _sanitize(resp.text), "type": "upstream_error"}}
    return JSONResponse(status_code=resp.status_code, content=content)


def _all_failed(kind: str, attempts: List[Dict[str, Any]]) -> JSONResponse:
    summary = "; ".join(
        f"{item['model']}#k{item['key']}={item['status']}" for item in attempts[-6:]
    )
    return JSONResponse(
        status_code=503,
        content={
            "error": {
                "message": f"Semua {kind} fallback gagal ({len(attempts)} percobaan): {summary}",
                "type": "upstream_unavailable",
                "code": "all_candidates_failed",
            }
        },
    )


def _proxy_chat(payload: Dict[str, Any]) -> JSONResponse:
    if not API_KEYS:
        return JSONResponse(
            status_code=503,
            content={"error": {"message": "MEM0_LLM_KEYS kosong di proxy", "type": "proxy_misconfigured"}},
        )

    requested_model = str(payload.get("model") or "").strip()
    models = _model_chain(requested_model)
    started = time.monotonic()
    deadline = started + CHAT_TOTAL_DEADLINE
    attempts: List[Dict[str, Any]] = []
    attempt_no = 0
    client_error: Optional[Tuple[int, bytes]] = None

    for model in models:
        if time.monotonic() >= deadline - 2:
            break
        model_5xx = 0
        for key_idx in _keyed_attempts(f"chat:{model}"):
            remaining = deadline - time.monotonic()
            if remaining <= 2:
                break
            key = API_KEYS[key_idx]
            body = dict(payload)
            body["model"] = model
            if body.get("stream"):
                body["stream"] = False
                body.pop("stream_options", None)
            attempt_no += 1
            attempt_started = time.monotonic()
            timeout = httpx.Timeout(
                connect=min(10.0, remaining),
                read=min(CHAT_ATTEMPT_TIMEOUT, remaining),
                write=min(20.0, remaining),
                pool=min(10.0, remaining),
            )
            try:
                resp = _CLIENT.post(
                    f"{BASE_URL}/chat/completions",
                    json=body,
                    headers={
                        "Authorization": f"Bearer {key}",
                        "Content-Type": "application/json",
                        "Accept": "application/json",
                    },
                    timeout=timeout,
                )
            except httpx.TimeoutException:
                elapsed = time.monotonic() - attempt_started
                _log_attempt("chat", model, key_idx, attempt_no, "timeout", elapsed)
                attempts.append({"model": model, "key": key_idx, "status": "timeout"})
                # Timeout model berarti model lambat/macet; langsung coba model lain.
                _cool_model(model, 15)
                break
            except httpx.HTTPError as exc:
                elapsed = time.monotonic() - attempt_started
                _log_attempt("chat", model, key_idx, attempt_no, "network_error", elapsed, _sanitize(type(exc).__name__))
                attempts.append({"model": model, "key": key_idx, "status": "network_error"})
                _cool_key(key_idx, f"chat:{model}", 10)
                continue

            elapsed = time.monotonic() - attempt_started
            status = resp.status_code
            if status == 200:
                _log_attempt("chat", model, key_idx, attempt_no, 200, elapsed)
                return _pass_through(resp)

            message = _upstream_error_summary(status, resp.content)
            _log_attempt("chat", model, key_idx, attempt_no, status, elapsed, _sanitize(message, 140))
            attempts.append({"model": model, "key": key_idx, "status": status})

            if status == 404:
                _cool_model(model, 600)
                break
            if status == 429:
                _cool_key(key_idx, f"chat:{model}", KEY_COOLDOWN_SECONDS)
                continue
            if status in (401, 403) or "API key not valid" in message or "API_KEY_INVALID" in message:
                _cool_key(key_idx, f"chat:{model}", 300)
                continue
            if status == 503:
                # High demand biasanya level model, langsung pindah model.
                _cool_model(model, 20)
                break
            if status == 408:
                _cool_key(key_idx, f"chat:{model}", 15)
                continue
            if status >= 500:
                # Coba satu key lain dulu (gangguan per-key), lalu pindah model.
                model_5xx += 1
                if model_5xx >= 2:
                    break
                continue
            if status in (400, 422):
                client_error = (status, resp.content)
                break
            _cool_key(key_idx, f"chat:{model}", 15)
        if client_error is not None:
            break

    if client_error is not None:
        status, raw = client_error
        try:
            import json

            content = json.loads(raw.decode("utf-8", "replace"))
        except Exception:
            content = {"error": {"message": _sanitize(raw.decode("utf-8", "replace")), "type": "upstream_error"}}
        return JSONResponse(status_code=status, content=content)
    return _all_failed("chat", attempts)


def _mrl_truncate_and_normalize(vec: List[float], target_dims: int) -> List[float]:
    sliced = vec[:target_dims] if target_dims > 0 and len(vec) > target_dims else list(vec)
    norm = math.sqrt(sum(float(x) * float(x) for x in sliced))
    if norm > 0.0:
        return [float(x) / norm for x in sliced]
    return [float(x) for x in sliced]


def _trim_local_embed_text(value: str, limit: int) -> str:
    """Pendekkan input panjang secara head+tail, bukan potong ekor saja.

    Embedding query add resmi Mem0 menerima gabungan pesan user+assistant yang
    bisa ribuan karakter. Menyimpan awal (tugas) dan akhir (hasil) jauh lebih
    berguna untuk pencarian memori terkait daripada membuang akhir percakapan.
    """
    if not value.strip():
        return " "
    if limit <= 0 or len(value) <= limit:
        return value
    sep = "\n…\n"
    budget = max(1, limit - len(sep))
    head = max(1, int(budget * 0.65))
    tail = max(0, budget - head)
    if tail <= 0:
        return value[:limit]
    return f"{value[:head].rstrip()}{sep}{value[-tail:].lstrip()}"


def _post_local_embed_batch(
    batch: List[Tuple[int, str]], target_dims: int
) -> Tuple[List[List[float]], int]:
    batch_texts = [text for _, text in batch]
    timeout = httpx.Timeout(connect=5.0, read=max(EMBED_ATTEMPT_TIMEOUT, 30.0), write=10.0, pool=5.0)
    try:
        resp = _CLIENT.post(
            f"{LOCAL_EMBED_URL}/v1/embeddings",
            json={"model": LOCAL_EMBED_MODEL, "input": batch_texts},
            headers={"Content-Type": "application/json", "Accept": "application/json"},
            timeout=timeout,
        )
    except httpx.HTTPError as exc:
        raise _EmbedJobError(
            503,
            f"Local embedder tidak dapat dihubungi: {_sanitize(type(exc).__name__)}",
            "local_embedder_unavailable",
            "network_error",
        ) from exc

    if resp.status_code != 200:
        message = _upstream_error_summary(resp.status_code, resp.content)
        raise _EmbedJobError(
            503 if resp.status_code >= 500 else resp.status_code,
            f"Local embedder error ({resp.status_code}): {message}",
            "local_embedder_error",
            resp.status_code,
        )

    try:
        data = resp.json()
    except ValueError as exc:
        raise _EmbedJobError(502, "Local embedder mengembalikan non-JSON", "local_embedder_error", "non_json") from exc

    usage = data.get("usage") or {}
    prompt_tokens = int(usage.get("prompt_tokens") or 0)
    items = data.get("data") or []
    if len(items) != len(batch):
        raise _EmbedJobError(
            502,
            f"Jumlah vektor lokal tidak cocok ({len(items)} vs {len(batch)})",
            "local_embedder_error",
            "count_mismatch",
        )
    vectors: List[List[float]] = []
    for item in items:
        embedding = item.get("embedding") if isinstance(item, dict) else None
        if not isinstance(embedding, list) or not embedding:
            raise _EmbedJobError(502, "Vektor kosong dari local embedder", "local_embedder_error", "empty_vector")
        vectors.append(_mrl_truncate_and_normalize(embedding, target_dims))
    return vectors, prompt_tokens


def _proxy_local_embeddings(payload: Dict[str, Any]) -> JSONResponse:
    raw_input = payload.get("input")
    if isinstance(raw_input, str):
        raw_items: List[str] = [raw_input]
    elif isinstance(raw_input, list):
        raw_items = [str(item) for item in raw_input]
    else:
        return JSONResponse(
            status_code=400,
            content={"error": {"message": "Field 'input' harus string atau list string", "type": "invalid_request_error"}},
        )

    inputs = [_trim_local_embed_text(item, LOCAL_EMBED_MAX_CHARS) for item in raw_items]
    trimmed_count = sum(1 for raw, trimmed in zip(raw_items, inputs) if len(raw) > len(trimmed))

    try:
        req_dims = int(payload.get("dimensions") or LOCAL_EMBED_DIMS)
    except (TypeError, ValueError):
        req_dims = LOCAL_EMBED_DIMS
    target_dims = req_dims if req_dims > 0 else LOCAL_EMBED_DIMS

    started = time.monotonic()
    out_data: List[Dict[str, Any]] = []
    total_prompt_tokens = 0
    total_queue_ms = 0.0
    total_run_ms = 0.0

    # Tiap batch <= LOCAL_EMBED_MAX_CHARS total (maks 4 item) agar satu job
    # antrean berdurasi pendek dan query pendek bisa menyela di antara batch.
    batch_char_limit = max(LOCAL_EMBED_MAX_CHARS, 256)
    batches: List[List[Tuple[int, str]]] = []
    cur_batch: List[Tuple[int, str]] = []
    cur_chars = 0
    for idx, txt in enumerate(inputs):
        if cur_batch and (len(cur_batch) >= 4 or cur_chars + len(txt) > batch_char_limit):
            batches.append(cur_batch)
            cur_batch = []
            cur_chars = 0
        cur_batch.append((idx, txt))
        cur_chars += len(txt)
    if cur_batch:
        batches.append(cur_batch)

    for batch in batches:
        is_short = max(len(txt) for _, txt in batch) <= LOCAL_EMBED_LONG_THRESHOLD
        priority = 0 if is_short else 1
        try:
            (vectors, prompt_tokens), queue_ms, meta = _EMBED_QUEUE.submit(
                priority, lambda b=batch: _post_local_embed_batch(b, target_dims)
            )
        except _EmbedJobError as exc:
            elapsed = time.monotonic() - started
            _log_attempt(
                "embeddings_local",
                LOCAL_EMBED_MODEL,
                -1,
                1,
                exc.log_status,
                elapsed,
                _sanitize(exc.message, 140),
            )
            return JSONResponse(
                status_code=exc.status_code,
                content={"error": {"message": exc.message, "type": exc.error_type}},
            )
        except Exception as exc:  # pragma: no cover - pengaman antrean
            elapsed = time.monotonic() - started
            _log_attempt(
                "embeddings_local",
                LOCAL_EMBED_MODEL,
                -1,
                1,
                "scheduler_error",
                elapsed,
                _sanitize(type(exc).__name__),
            )
            return JSONResponse(
                status_code=503,
                content={
                    "error": {
                        "message": f"Local embedder scheduler error: {_sanitize(type(exc).__name__)}",
                        "type": "local_embedder_error",
                    }
                },
            )
        total_queue_ms += queue_ms
        total_run_ms += float(meta.get("run_ms") or 0.0)
        total_prompt_tokens += prompt_tokens
        for (orig_idx, _), vector in zip(batch, vectors):
            out_data.append({"object": "embedding", "index": orig_idx, "embedding": vector})

    elapsed = time.monotonic() - started
    _log_attempt(
        "embeddings_local",
        LOCAL_EMBED_MODEL,
        -1,
        1,
        200,
        elapsed,
        (
            f"n={len(out_data)} dims={target_dims} batches={len(batches)} trimmed={trimmed_count} "
            f"qwait_ms={total_queue_ms:.0f} run_ms={total_run_ms:.0f} pending={_EMBED_QUEUE.pending()}"
        ),
    )
    return JSONResponse(
        status_code=200,
        content={
            "object": "list",
            "data": out_data,
            "model": str(payload.get("model") or LOCAL_EMBED_MODEL),
            "usage": {"prompt_tokens": total_prompt_tokens, "total_tokens": total_prompt_tokens},
        },
    )

def _proxy_embeddings(payload: Dict[str, Any]) -> JSONResponse:
    if LOCAL_EMBED_URL:
        return _proxy_local_embeddings(payload)
    if not API_KEYS:
        return JSONResponse(
            status_code=503,
            content={"error": {"message": "MEM0_LLM_KEYS kosong di proxy", "type": "proxy_misconfigured"}},
        )
    known = EMBED_MODEL.removeprefix("models/")
    requested = str(payload.get("model") or EMBED_MODEL).strip()
    requested_base = requested.removeprefix("models/")
    model = EMBED_MODEL if not requested_base or requested_base == known else requested

    started = time.monotonic()
    deadline = started + EMBED_TOTAL_DEADLINE
    attempts: List[Dict[str, Any]] = []
    attempt_no = 0

    for key_idx in _keyed_attempts("embeddings"):
        remaining = deadline - time.monotonic()
        if remaining <= 1:
            break
        key = API_KEYS[key_idx]
        body = dict(payload)
        body["model"] = model
        attempt_no += 1
        attempt_started = time.monotonic()
        timeout = httpx.Timeout(
            connect=min(8.0, remaining),
            read=min(EMBED_ATTEMPT_TIMEOUT, remaining),
            write=min(10.0, remaining),
            pool=min(8.0, remaining),
        )
        try:
            resp = _CLIENT.post(
                f"{BASE_URL}/embeddings",
                json=body,
                headers={
                    "Authorization": f"Bearer {key}",
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                },
                timeout=timeout,
            )
        except httpx.TimeoutException:
            elapsed = time.monotonic() - attempt_started
            _log_attempt("embeddings", model, key_idx, attempt_no, "timeout", elapsed)
            attempts.append({"model": model, "key": key_idx, "status": "timeout"})
            _cool_key(key_idx, "embeddings", 10)
            continue
        except httpx.HTTPError as exc:
            elapsed = time.monotonic() - attempt_started
            _log_attempt("embeddings", model, key_idx, attempt_no, "network_error", elapsed, _sanitize(type(exc).__name__))
            attempts.append({"model": model, "key": key_idx, "status": "network_error"})
            _cool_key(key_idx, "embeddings", 10)
            continue

        elapsed = time.monotonic() - attempt_started
        status = resp.status_code
        if status == 200:
            _log_attempt("embeddings", model, key_idx, attempt_no, 200, elapsed)
            return _pass_through(resp)
        message = _upstream_error_summary(status, resp.content)
        _log_attempt("embeddings", model, key_idx, attempt_no, status, elapsed, _sanitize(message, 140))
        attempts.append({"model": model, "key": key_idx, "status": status})
        if status in (400, 422) and "API key not valid" not in message and "API_KEY_INVALID" not in message:
            return _pass_through(resp)
        if status in (401, 403, 429) or "API key not valid" in message or "API_KEY_INVALID" in message:
            _cool_key(key_idx, "embeddings", KEY_COOLDOWN_SECONDS if status == 429 else 300)
            continue
        if status == 404:
            return _pass_through(resp)
        _cool_key(key_idx, "embeddings", 15)

    return _all_failed("embeddings", attempts)


@app.get("/health")
def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "service": "mem0-llm-proxy",
        "keys": len(API_KEYS),
        "models": CHAT_MODELS,
        "embed_model": LOCAL_EMBED_MODEL if LOCAL_EMBED_URL else EMBED_MODEL,
        "embed_backend": "local" if LOCAL_EMBED_URL else "gemini",
        "embed_dims": LOCAL_EMBED_DIMS if LOCAL_EMBED_URL else 768,
        "embed_max_chars": LOCAL_EMBED_MAX_CHARS if LOCAL_EMBED_URL else None,
        "embed_long_threshold": LOCAL_EMBED_LONG_THRESHOLD if LOCAL_EMBED_URL else None,
        "embed_queue_pending": _EMBED_QUEUE.pending() if LOCAL_EMBED_URL else 0,
        "base_url": BASE_URL,
    }


@app.post("/v1/chat/completions")
@app.post("/chat/completions")
async def chat_completions(request: Request) -> JSONResponse:
    try:
        payload = await request.json()
    except Exception:
        return JSONResponse(status_code=400, content={"error": {"message": "Invalid JSON body"}})
    if not isinstance(payload, dict):
        return JSONResponse(status_code=400, content={"error": {"message": "JSON object required"}})
    return await run_in_threadpool(_proxy_chat, payload)


@app.post("/v1/embeddings")
@app.post("/embeddings")
async def embeddings(request: Request) -> JSONResponse:
    try:
        payload = await request.json()
    except Exception:
        return JSONResponse(status_code=400, content={"error": {"message": "Invalid JSON body"}})
    if not isinstance(payload, dict):
        return JSONResponse(status_code=400, content={"error": {"message": "JSON object required"}})
    return await run_in_threadpool(_proxy_embeddings, payload)
