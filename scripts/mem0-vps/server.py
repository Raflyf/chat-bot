"""Mem0 OSS HTTP server (self-hosted di VPS InstaBox).

Menjalankan Mem0 OSS (Qdrant lokal + embedder MiniLM-L6-v2) dengan rotasi
8 API key Gemini untuk operasi berbasis LLM (add/infer). Kompatibel dengan
jalur REST Mem0 Platform agar bisa dipakai Swagger UI dan dashboard web.

Environment (lihat /data/mem0/mem0.env):
  MEM0_SERVER_API_KEY   token wajib untuk semua endpoint ber-auth
  MEM0_LLM_KEYS         daftar API key Gemini dipisah koma
  MEM0_LLM_MODELS       daftar model dipisah koma (fallback berurutan)
  MEM0_LLM_BASE_URL     base URL OpenAI-compatible (Gemini OpenAI gateway)
"""
import hmac
import itertools
import os
import sqlite3
import threading
import uuid
from collections import Counter
from typing import Any, Dict, List, Optional

from fastapi import Body, Depends, FastAPI, HTTPException, Query, Request
from mem0 import Memory

API_TOKEN = os.environ["MEM0_SERVER_API_KEY"]
LLM_KEYS = [k.strip() for k in os.environ.get("MEM0_LLM_KEYS", "").split(",") if k.strip()]
if not LLM_KEYS:
    single = os.environ.get("MEM0_LLM_API_KEY", "").strip()
    if single:
        LLM_KEYS = [single]

LLM_BASE_URL = os.environ.get("MEM0_LLM_BASE_URL", "https://generativelanguage.googleapis.com/v1beta/openai/")
LLM_MODELS = [
    m.strip()
    for m in os.environ.get("MEM0_LLM_MODELS", "gemini-4-hydrogen,gemini-3.8-flash,gemini-4-argon").split(",")
    if m.strip()
]

HISTORY_DB_PATH = "/data/mem0/history.db"
COLLECTION_NAME = "mem0_memories"
EMBEDDER_MODEL = "sentence-transformers/all-MiniLM-L6-v2"
EMBEDDING_DIMS = 384

_rr_lock = threading.Lock()
_rr_iter = itertools.cycle(range(len(LLM_KEYS)))

cfg = {
    "llm": {
        "provider": "openai",
        "config": {
            "model": LLM_MODELS[0],
            "api_key": LLM_KEYS[0],
            "openai_base_url": LLM_BASE_URL,
            "temperature": 0.1,
            "max_tokens": 1500,
        },
    },
    "embedder": {
        "provider": "huggingface",
        "config": {
            "model": EMBEDDER_MODEL,
        },
    },
    "vector_store": {
        "provider": "qdrant",
        "config": {
            "collection_name": COLLECTION_NAME,
            "path": "/data/mem0/qdrant",
            "embedding_model_dims": EMBEDDING_DIMS,
            "on_disk": True,
        },
    },
    "history_db_path": HISTORY_DB_PATH,
    "version": "v1.1",
}
_memory = Memory.from_config(cfg)

app = FastAPI(title="Mem0 OSS Server", version="1.3.0")


def _next_start_idx() -> int:
    with _rr_lock:
        return next(_rr_iter)


def verify_auth(request: Request):
    auth = request.headers.get("authorization", "")
    xkey = request.headers.get("x-api-key", "")
    token = ""
    if auth.lower().startswith("token "):
        token = auth[6:].strip()
    elif auth.lower().startswith("bearer "):
        token = auth[7:].strip()
    elif xkey:
        token = xkey.strip()
    if not token or not hmac.compare_digest(token, API_TOKEN):
        raise HTTPException(status_code=401, detail="Invalid or missing API key")


def _extract_scope(body: Dict[str, Any]) -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    for k in ("user_id", "agent_id", "app_id", "run_id"):
        if body.get(k):
            out[k] = body[k]
    filters = body.get("filters")
    if isinstance(filters, dict):
        for k in ("user_id", "agent_id", "app_id", "run_id"):
            if k not in out and isinstance(filters.get(k), str):
                out[k] = filters[k]
        for op in ("AND", "OR"):
            if isinstance(filters.get(op), list):
                for item in filters[op]:
                    if isinstance(item, dict):
                        for k in ("user_id", "agent_id", "app_id", "run_id"):
                            if k not in out and isinstance(item.get(k), str):
                                out[k] = item[k]
    return out


def _scope_filters(scope: Dict[str, Any]) -> Dict[str, str]:
    return {k: v for k, v in scope.items() if k in ("user_id", "agent_id", "run_id") and v}


def _clamp_limit(raw: Any, default: int = 200, maximum: int = 1000) -> int:
    try:
        val = int(raw)
    except (TypeError, ValueError):
        val = default
    return max(1, min(maximum, val))


def _format_raw_points(limit: int) -> List[Dict[str, Any]]:
    """Fallback manual: baca payload mentah Qdrant bila API internal Mem0 berubah."""
    raw = _memory.vector_store.list(filters=None, top_k=limit)
    points = raw
    if isinstance(raw, tuple):
        points = raw[0] if raw and isinstance(raw[0], (list, tuple)) else raw
    if not isinstance(points, list):
        return []
    items: List[Dict[str, Any]] = []
    promoted = {"user_id", "agent_id", "run_id", "hash", "created_at", "updated_at", "expiration_date", "data", "text_lemmatized"}
    for p in points:
        payload = getattr(p, "payload", None) or {}
        if not isinstance(payload, dict):
            payload = {}
        item: Dict[str, Any] = {
            "id": getattr(p, "id", None) or payload.get("id") or "",
            "memory": payload.get("data") or payload.get("memory") or "",
        }
        for k in ("user_id", "agent_id", "run_id", "hash", "created_at", "updated_at"):
            if payload.get(k) is not None:
                item[k] = payload[k]
        extra = {k: v for k, v in payload.items() if k not in promoted}
        if extra:
            item["metadata"] = extra
        items.append(item)
    return items


def _collect_memories(scope: Dict[str, Any], limit: int) -> List[Dict[str, Any]]:
    """Ambil memori (dengan/tanpa filter scope), urut terbaru dulu."""
    filters = _scope_filters(scope)
    fetch_limit = max(limit * 4, 500)
    try:
        # Mem0 2.x: get_all() menolak filters kosong, tetapi helper internal
        # _get_all_from_vector_store() bisa membaca seluruh koleksi Qdrant.
        items = _memory._get_all_from_vector_store(filters, fetch_limit, False, None)
    except Exception:
        if filters:
            res = _memory.get_all(filters=filters, top_k=limit)
            items = res.get("results", []) if isinstance(res, dict) else res
        else:
            items = _format_raw_points(fetch_limit)
    if not isinstance(items, list):
        items = []
    items = [m for m in items if isinstance(m, dict)]
    items.sort(key=lambda m: str(m.get("updated_at") or m.get("created_at") or ""), reverse=True)
    return items[:limit]


def _total_count() -> int:
    try:
        info = _memory.vector_store.col_info()
        count = getattr(info, "points_count", None)
        if count is None and isinstance(info, dict):
            count = info.get("points_count")
        if count is not None:
            return int(count)
    except Exception:
        pass
    try:
        return len(_collect_memories({}, 10000))
    except Exception:
        return 0


def _facets(items: List[Dict[str, Any]], key: str) -> List[Dict[str, Any]]:
    counter = Counter(str(m[key]) for m in items if m.get(key))
    return [
        {"id": k, "count": v}
        for k, v in sorted(counter.items(), key=lambda kv: (-kv[1], kv[0]))
    ]


def _recent_history(limit: int) -> List[Dict[str, Any]]:
    if not os.path.exists(HISTORY_DB_PATH):
        return []
    try:
        con = sqlite3.connect(f"file:{HISTORY_DB_PATH}?mode=ro", uri=True, timeout=3)
        con.row_factory = sqlite3.Row
        rows = con.execute(
            """
            SELECT id, memory_id, old_memory, new_memory, event, created_at, updated_at
            FROM history
            ORDER BY COALESCE(updated_at, created_at) DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
        con.close()
        return [dict(r) for r in rows]
    except Exception:
        return []


@app.get("/health")
def health():
    return {"status": "ok", "keys": len(LLM_KEYS), "models": LLM_MODELS}


@app.get("/v1/ping/", dependencies=[Depends(verify_auth)])
def ping():
    return {
        "status": "ok",
        "backend": "oss-vps",
        "keys": len(LLM_KEYS),
        "models": LLM_MODELS,
        "version": app.version,
    }


@app.get("/v1/event/{event_id}/", dependencies=[Depends(verify_auth)])
def event_status(event_id: str):
    return {"id": event_id, "status": "SUCCEEDED", "results": []}


@app.get("/v1/stats/", dependencies=[Depends(verify_auth)])
def stats():
    items = _collect_memories({}, 5000)
    latest = items[0].get("updated_at") or items[0].get("created_at") if items else None
    return {
        "total": _total_count(),
        "sampled": len(items),
        "users": _facets(items, "user_id"),
        "agents": _facets(items, "agent_id"),
        "runs": _facets(items, "run_id"),
        "latest_at": latest,
        "models": LLM_MODELS,
        "keys": len(LLM_KEYS),
        "backend": "oss-vps",
        "version": app.version,
        "collection": COLLECTION_NAME,
        "embedder": EMBEDDER_MODEL,
        "embedding_dims": EMBEDDING_DIMS,
    }


@app.get("/v1/history/", dependencies=[Depends(verify_auth)])
def history(limit: int = Query(20, ge=1, le=100)):
    results = _recent_history(limit)
    return {"count": len(results), "results": results}


@app.post("/v3/memories/add/", dependencies=[Depends(verify_auth)])
@app.post("/v1/memories/", dependencies=[Depends(verify_auth)])
def add_memories(body: Dict[str, Any]):
    messages = body.get("messages") or body.get("text")
    if not messages:
        raise HTTPException(status_code=400, detail="messages is required")
    scope = _extract_scope(body)
    kwargs: Dict[str, Any] = {
        "user_id": scope.get("user_id"),
        "agent_id": scope.get("agent_id"),
        "run_id": scope.get("run_id"),
        "metadata": body.get("metadata"),
        "infer": body.get("infer", True),
    }
    kwargs = {k: v for k, v in kwargs.items() if v is not None}
    if not any(k in kwargs for k in ("user_id", "agent_id", "run_id")):
        raise HTTPException(status_code=400, detail="One of user_id, agent_id, run_id is required")

    start = _next_start_idx()
    last_err = None
    for model_name in LLM_MODELS:
        for offset in range(len(LLM_KEYS)):
            idx = (start + offset) % len(LLM_KEYS)
            try:
                with _rr_lock:
                    _memory.llm.client.api_key = LLM_KEYS[idx]
                    _memory.llm.config.model = model_name
                    res = _memory.add(messages, **kwargs)
                results = res.get("results", []) if isinstance(res, dict) else res
                return {
                    "event_id": f"sync-{uuid.uuid4()}",
                    "status": "SUCCEEDED",
                    "model_used": model_name,
                    "results": results,
                }
            except Exception as exc:
                last_err = exc
                continue
    raise HTTPException(status_code=502, detail=f"All {len(LLM_KEYS)} keys x {len(LLM_MODELS)} models failed: {last_err}")


@app.post("/v3/memories/search/", dependencies=[Depends(verify_auth)])
@app.post("/v2/memories/search/", dependencies=[Depends(verify_auth)])
@app.post("/v1/memories/search/", dependencies=[Depends(verify_auth)])
@app.post("/search", dependencies=[Depends(verify_auth)])
def search_memories(body: Dict[str, Any]):
    query = str(body.get("query") or "").strip()
    if not query:
        return {"results": []}
    scope = _extract_scope(body)
    limit = _clamp_limit(body.get("top_k") or body.get("limit") or 10, default=10, maximum=100)
    f = _scope_filters(scope)
    if f:
        res = _memory.search(query=query, filters=f, top_k=limit)
        results = res.get("results", []) if isinstance(res, dict) else res
    else:
        # Memory.search() di Mem0 2.x mewajibkan filter entity; untuk pencarian
        # global lintas seluruh koleksi pakai pipeline vektor internalnya.
        try:
            results = _memory._search_vector_store(query, None, limit)
        except Exception:
            q_low = query.lower()
            results = [
                {**m, "score": 0.5}
                for m in _collect_memories({}, 500)
                if q_low in str(m.get("memory") or "").lower()
            ][:limit]
    return {"results": results or []}


@app.post("/v3/memories/", dependencies=[Depends(verify_auth)])
@app.post("/v2/memories/", dependencies=[Depends(verify_auth)])
@app.get("/v1/memories/", dependencies=[Depends(verify_auth)])
def list_memories(request: Request, body: Optional[Dict[str, Any]] = Body(default=None)):
    b = body or {}
    scope = _extract_scope(b)
    for k in ("user_id", "agent_id", "run_id"):
        v = request.query_params.get(k)
        if v and k not in scope:
            scope[k] = v
    limit = _clamp_limit(
        request.query_params.get("limit")
        or request.query_params.get("top_k")
        or b.get("limit")
        or b.get("top_k"),
        default=200,
        maximum=1000,
    )
    results = _collect_memories(scope, limit)
    return {
        "count": len(results),
        "total": _total_count(),
        "next": None,
        "previous": None,
        "results": results,
    }


@app.get("/v1/memories/{memory_id}/", dependencies=[Depends(verify_auth)])
def get_memory(memory_id: str):
    try:
        return _memory.get(memory_id)
    except Exception as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.put("/v1/memories/{memory_id}/", dependencies=[Depends(verify_auth)])
def update_memory(memory_id: str, body: Dict[str, Any]):
    text = body.get("text") or body.get("data") or body.get("memory")
    if not text or not str(text).strip():
        raise HTTPException(status_code=400, detail="text is required")
    try:
        return _memory.update(memory_id=memory_id, data=str(text))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.delete("/v1/memories/{memory_id}/", dependencies=[Depends(verify_auth)])
def delete_memory(memory_id: str):
    try:
        _memory.delete(memory_id=memory_id)
    except Exception as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    return {"message": "Memory deleted successfully"}


@app.delete("/v1/memories/", dependencies=[Depends(verify_auth)])
def delete_all_memories(request: Request):
    kwargs = {}
    for k in ("user_id", "agent_id", "run_id"):
        v = request.query_params.get(k)
        if v and v != "*":
            kwargs[k] = v
    if kwargs:
        _memory.delete_all(**kwargs)
    return {"message": "Memories deleted successfully"}
