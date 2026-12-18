#!/usr/bin/env python3
"""OpenAI-compatible local proxy untuk LLM/embedding Mem0 dengan fallback otomatis.

Dipakai oleh container Mem0 official (provider `openai` + `openai_base_url`) agar
request tidak gagal total ketika satu API key kena limit/429/401 atau satu model
sedang 503 high demand/tidak tersedia (404/timeout). Proxy berjalan di jaringan
internal Docker `mem0_network` dan tidak dipublikasikan ke host/Internet.
"""

from __future__ import annotations

import logging
import os
import threading
import time
from typing import Any, Dict, List, Optional, Tuple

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


def _proxy_embeddings(payload: Dict[str, Any]) -> JSONResponse:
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
        "embed_model": EMBED_MODEL,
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
