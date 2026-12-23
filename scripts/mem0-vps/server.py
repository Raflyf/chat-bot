"""Gateway kompatibilitas REST Mem0 Platform di depan server resmi Mem0 OSS.

Arsitektur VPS:
- Server resmi Mem0 (repo mem0ai/mem0, folder ``server/``, tag v2.2.1) berjalan
  lewat Docker Compose di ``/data/mem0/official`` dengan Postgres + pgvector,
  Alembic, JWT admin, API key per-user, request log, entities, dan ``/configure``.
  API resmi mendengarkan di ``127.0.0.1:8888``.
- File ini adalah gateway ringan di port 8000 yang mempertahankan jalur REST ala
  Mem0 Platform (``/v1/...``, ``/v2/...``, ``/v3/...``) yang dipakai plugin coding
  agent (Antigravity/Codex/Cursor) dan dashboard web. Gateway tidak menyimpan
  memori atau vektor sendiri; semua operasi memori diteruskan ke API server resmi.

Environment:
  MEM0_SERVER_API_KEY     token klien wajib (sama dengan ADMIN_API_KEY server resmi)
  MEM0_UPSTREAM_URL       default http://127.0.0.1:8888
  MEM0_UPSTREAM_API_KEY   default sama dengan MEM0_SERVER_API_KEY
  MEM0_HISTORY_DB_PATH    default /data/mem0/official/history/history.db
  MEM0_UPSTREAM_TIMEOUT   default 110 detik
"""
from __future__ import annotations

import asyncio
import concurrent.futures
import hmac
import json
import os
import re
import sqlite3
import threading
import time
import uuid
from collections import Counter
from typing import Any, Dict, Iterable, List, Optional

import httpx
from fastapi import Body, Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse

API_TOKEN = os.environ["MEM0_SERVER_API_KEY"]
UPSTREAM_URL = os.environ.get("MEM0_UPSTREAM_URL", "http://127.0.0.1:8888").rstrip("/")
UPSTREAM_API_KEY = os.environ.get("MEM0_UPSTREAM_API_KEY", API_TOKEN)
HISTORY_DB_PATH = os.environ.get("MEM0_HISTORY_DB_PATH", "/data/mem0/official/history/history.db")
UPSTREAM_TIMEOUT = float(os.environ.get("MEM0_UPSTREAM_TIMEOUT", "110"))
ALL_MEMORIES_LIMIT = 1000
APP_VERSION = "2.2.1-official"
# /v1/ping, /v1/stats, dan add dengan infer=true semuanya butuh ringkasan
# konfigurasi upstream. Tanpa cache, tiap panggilan menulis baris /configure
# baru ke request log resmi dan membuat dashboard tampak seperti polling.
CONFIG_CACHE_TTL = float(os.environ.get("MEM0_CONFIG_CACHE_TTL", "900"))
_config_summary_cache: Dict[str, Any] = {}
_config_summary_cached_at = 0.0
_config_summary_lock = threading.Lock()

# ---------------------------------------------------------------------------
# Scope kanonik: nama jelas (user/proyek/harness/pekerjaan), bukan angka/hash
# ---------------------------------------------------------------------------
CANONICAL_USER_ID = "rafly"
WORKSPACE_APP_ID = "rafly-workspace"
_WILDCARD_RE = re.compile(r"^\*+$")

USER_ID_ALIASES: Dict[str, str] = {
    "user_e82e08f590f5": CANONICAL_USER_ID,
    "12763525": CANONICAL_USER_ID,
    "12758049": CANONICAL_USER_ID,
    "12763252": "mem0-cloud-demo",
}

# raw app_id (basename workspace / remote owner-repo) -> nama proyek/work kanonik
APP_ID_ALIASES: Dict[str, str] = {
    "project": WORKSPACE_APP_ID,
    "raflyf-chat-bot": "chat-bot-rebuild",
    "chat-bot": "chat-bot-rebuild",
    "raflyf-raflyfporto": "porto-migrasi",
    "rafly-firmansyah-portfolio": "porto-migrasi",
    "raflyf-agx-agent": "agx",
    "raflyf-fotokitablur": "foto_kita_blur_rebuild",
    "raflyf-livelydesk": "LivelyDesk",
    "raflyf-openplagiarismchecker": "plagiarism_checker",
    "raflyf-laser_pointer_ppt": "pointer_PPT",
    "raflyf-raflyf": "Raflyf",
    "raflyf-rusthop": "RustHop",
    "raflyf-snapgent-connector-rebuild": "snapgent-connector-main-rebuild-rust",
    "raflyf-solar_system": "solarsistem",
    "raflyf-transparentbar": "transparentbar",
    "raflyf-wallpaperlive": "WallpaperLive",
    "raflyf-webcoklat": "webcoklat",
}

AGENT_ID_ALIASES: Dict[str, str] = {
    "1268570": "cloud-import",
    "1268572": "cloud-import",
}

HARNESS_BY_APPLICATION: Dict[str, str] = {
    "antigravity": "antigravity",
    "codex": "codex",
    "cursor": "cursor",
    "claude-code": "claude-code",
    "opencode": "opencode",
    "dsh": "dsh",
}

HARNESS_BY_SOURCE: Dict[str, str] = {
    "antigravity_plugin": "antigravity",
    "codex_plugin": "codex",
    "cursor_plugin": "cursor",
    "claude_code_plugin": "claude-code",
    "opencode": "opencode",
    "opencode_plugin": "opencode",
    "pre-compaction": "opencode",
    "deepseek_harness": "dsh",
    "video-studio-sync": "sync",
    "video_studio_sync": "sync",
    "cloud-import": "cloud-import",
    "vps-import": "vps-import",
}

LIVE_HARNESSES = {"opencode", "antigravity", "codex", "cursor", "claude-code", "dsh"}
WORK_LABEL_HARNESSES = LIVE_HARNESSES | {"sync"}


def _alias_user(value: Any) -> Any:
    if not isinstance(value, str):
        return value
    raw = value.strip()
    if not raw or _WILDCARD_RE.fullmatch(raw):
        return raw
    return USER_ID_ALIASES.get(raw, raw)


def _alias_app(value: Any) -> Any:
    if not isinstance(value, str):
        return value
    raw = value.strip()
    if not raw or _WILDCARD_RE.fullmatch(raw):
        return raw
    return APP_ID_ALIASES.get(raw.lower(), raw)


def _alias_agent(value: Any) -> Any:
    if not isinstance(value, str):
        return value
    raw = value.strip()
    if not raw or _WILDCARD_RE.fullmatch(raw):
        return raw
    return AGENT_ID_ALIASES.get(raw, raw)


_KIND_RULES = (
    (
        "error_resolution",
        re.compile(
            r"\b(?:error|exception|traceback|panic|failed|failure|bug|root\s+cause|fix(?:ed)?|perbaikan|gagal|regression)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "decision",
        re.compile(
            r"\b(?:decision|decided|architecture|chose|chosen|keputusan|dipilih|trade-?off|constraint)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "implementation",
        re.compile(
            r"\b(?:implemented|added|created|updated|configured|deployed|refactored|migrated|built)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "verification",
        re.compile(
            r"\b(?:verified|tested|passed|validated|confirmed|checked)\b",
            re.IGNORECASE,
        ),
    ),
)


def _infer_kind(messages: Any, metadata: Dict[str, Any]) -> str:
    """Klasifikasi deterministik saat plugin tidak mengirim metadata.kind.

    Aturan dan urutannya sama dengan adapter OpenCode (`classifyCaptureKind`):
    error_resolution -> decision -> implementation -> verification ->
    project_learning. Capture khusus memakai kind eksplisit dari mode-nya.
    """
    mode = str(metadata.get("capture_mode") or "").strip().lower()
    if mode == "session_digest":
        return "session_summary"
    if mode == "self_learning":
        return "error_resolution"

    parts: List[str] = []
    if isinstance(messages, str):
        parts.append(messages)
    elif isinstance(messages, list):
        for msg in messages:
            if isinstance(msg, dict) and isinstance(msg.get("content"), str):
                parts.append(msg["content"])
    elif isinstance(messages, dict) and isinstance(messages.get("content"), str):
        parts.append(messages["content"])
    text = "\n".join(parts)
    for kind, pattern in _KIND_RULES:
        if pattern.search(text):
            return kind
    return "project_learning"


def _ensure_metadata_kind(messages: Any, metadata: Dict[str, Any]) -> bool:
    if str(metadata.get("kind") or "").strip():
        return False
    metadata["kind"] = _infer_kind(messages, metadata)
    return True


def _message_body_kind(body: Dict[str, Any]) -> bool:
    """Lengkapi metadata.kind pada payload add resmi (`POST /memories`)."""
    messages = body.get("messages")
    if messages is None and isinstance(body.get("text"), str):
        messages = body["text"]
    if not messages:
        return False
    metadata = body.get("metadata") if isinstance(body.get("metadata"), dict) else None
    probe = dict(metadata or {})
    if str(probe.get("kind") or "").strip():
        return False
    if metadata is None:
        metadata = {}
        body["metadata"] = metadata
    return _ensure_metadata_kind(messages, metadata)


def _harness_from_request(request: Request, metadata: Dict[str, Any], body: Dict[str, Any]) -> str:
    for candidate in (metadata.get("source"), body.get("source")):
        if isinstance(candidate, str) and candidate.strip():
            mapped = HARNESS_BY_SOURCE.get(candidate.strip().lower())
            if mapped:
                return mapped
    application = (request.headers.get("x-application") or "").strip().lower()
    return HARNESS_BY_APPLICATION.get(application, "")


def _map_condition_values(value: Any, mapper) -> Any:
    if isinstance(value, str):
        return mapper(value)
    if isinstance(value, list):
        return [mapper(item) if isinstance(item, str) else item for item in value]
    if isinstance(value, dict):
        mapped: Dict[str, Any] = {}
        for operator, target in value.items():
            if operator in ("eq", "ne") and isinstance(target, str):
                mapped[operator] = mapper(target)
            elif operator in ("in", "nin") and isinstance(target, list):
                mapped[operator] = [mapper(item) if isinstance(item, str) else item for item in target]
            else:
                mapped[operator] = target
        return mapped
    return value


def _canonicalize_filter_node(node: Any) -> Any:
    if isinstance(node, list):
        return [_canonicalize_filter_node(item) for item in node]
    if not isinstance(node, dict):
        return node
    rest: Dict[str, Any] = {}
    run_alternatives: List[Any] = []
    for key, value in node.items():
        if key in ("AND", "OR", "NOT"):
            rest[key] = _canonicalize_filter_node(value)
        elif key == "metadata" and isinstance(value, dict):
            rest[key] = _canonicalize_filter_node(value)
        elif key == "user_id":
            rest[key] = _map_condition_values(value, _alias_user)
        elif key == "app_id":
            rest[key] = _map_condition_values(value, _alias_app)
        elif key == "agent_id":
            rest[key] = _map_condition_values(value, _alias_agent)
        elif key == "run_id" and isinstance(value, str) and value.strip():
            raw_run = value.strip()
            # run_id kanonik = label pekerjaan; id sesi asli disimpan di session_id.
            run_alternatives.append({"OR": [{"run_id": raw_run}, {"session_id": raw_run}]})
        else:
            rest[key] = value
    parts: List[Any] = []
    if rest:
        parts.append(rest)
    parts.extend(run_alternatives)
    if not parts:
        return {}
    if len(parts) == 1:
        return parts[0]
    return {"AND": parts}


def _is_workspace_app(value: Any) -> bool:
    if isinstance(value, str):
        return _alias_app(value) == WORKSPACE_APP_ID
    if isinstance(value, dict) and isinstance(value.get("eq"), str):
        return _alias_app(value["eq"]) == WORKSPACE_APP_ID
    return False


def _expand_workspace_app(node: Any) -> Any:
    """Pencarian dari workspace root (D:\\code\\project) berlaku lintas proyek milik user."""
    if isinstance(node, list):
        return [_expand_workspace_app(item) for item in node]
    if not isinstance(node, dict):
        return node
    expanded: Dict[str, Any] = {}
    for key, value in node.items():
        if key == "app_id" and _is_workspace_app(value):
            continue
        if key in ("AND", "OR", "NOT", "metadata"):
            expanded[key] = _expand_workspace_app(value)
        else:
            expanded[key] = value
    return expanded


def _canonicalize_filters(filters: Any) -> Any:
    """Petakan alias scope lama ke nama kanonik dan buka scope workspace-root."""
    if not isinstance(filters, dict) or not filters:
        return filters if isinstance(filters, dict) else {}
    return _expand_workspace_app(_canonicalize_filter_node(filters))


_LEGACY_HASH_AGENT_RE = re.compile(r"^(?:local-.+-[0-9a-f]{10}|[A-Za-z0-9_.-]+-[0-9a-f]{10})$")
_SESSION_ID_RE = re.compile(
    r"^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
    r"|ses_[A-Za-z0-9_]+|sess[_-][A-Za-z0-9_-]+|\d+)$",
    re.IGNORECASE,
)


def _is_session_id(value: Any) -> bool:
    return isinstance(value, str) and bool(_SESSION_ID_RE.match(value.strip()))


def _canonical_agent_id(raw: Any, harness: str) -> str:
    """Agent scope = nama harness; alias angka lama tetap dipetakan."""
    value = raw.strip() if isinstance(raw, str) else ""
    if value and not _WILDCARD_RE.fullmatch(value):
        if value in AGENT_ID_ALIASES:
            return AGENT_ID_ALIASES[value]
        if not _LEGACY_HASH_AGENT_RE.match(value):
            return value
    return harness or "api"

app = FastAPI(
    title="Mem0 VPS Gateway (Official OSS Server)",
    description=(
        "Gateway kompatibilitas jalur REST Mem0 Platform di depan server resmi "
        "Mem0 OSS (mem0ai/mem0 server/, v2.2.1)."
    ),
    version=APP_VERSION,
)

_client = httpx.Client(
    base_url=UPSTREAM_URL,
    timeout=httpx.Timeout(UPSTREAM_TIMEOUT, connect=5.0),
)
_events_lock = threading.Lock()
_events: Dict[str, Dict[str, Any]] = {}
_MAX_EVENTS = 500
_ADD_SEMAPHORE = threading.BoundedSemaphore(max(1, int(os.environ.get("MEM0_UPSTREAM_ADD_CONCURRENCY", "4"))))
_HOP_BY_HOP_HEADERS = {
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "trailers",
    "transfer-encoding",
    "upgrade",
    "host",
    "content-length",
    "content-encoding",
    "accept-encoding",
}


# ---------------------------------------------------------------------------
# Auth gateway
# ---------------------------------------------------------------------------

def _request_api_token(request: Request) -> str:
    auth = request.headers.get("authorization", "")
    xkey = request.headers.get("x-api-key", "")
    if auth.lower().startswith("token "):
        return auth[6:].strip()
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    if xkey:
        return xkey.strip()
    return ""


def verify_auth(request: Request):
    token = _request_api_token(request)
    if not token or not hmac.compare_digest(token, API_TOKEN):
        raise HTTPException(status_code=401, detail="Invalid or missing API key")


# ---------------------------------------------------------------------------
# Upstream resmi
# ---------------------------------------------------------------------------

def _sanitize_detail(value: Any) -> str:
    if isinstance(value, str):
        return value.strip()[:600]
    try:
        return json.dumps(value, ensure_ascii=False)[:600]
    except Exception:
        return str(value)[:600]


def _extract_error_detail(resp: httpx.Response) -> str:
    try:
        payload = resp.json()
    except ValueError:
        return (resp.text or f"HTTP {resp.status_code}").strip()[:600]
    if isinstance(payload, dict):
        for key in ("detail", "error", "message"):
            if payload.get(key) is not None:
                return _sanitize_detail(payload[key])
    return _sanitize_detail(payload)


def _upstream(
    method: str,
    path: str,
    *,
    params: Optional[Dict[str, Any]] = None,
    json_body: Optional[Any] = None,
    timeout: Optional[float] = None,
) -> Any:
    headers = {"X-API-Key": UPSTREAM_API_KEY, "Accept": "application/json"}
    try:
        resp = _client.request(
            method,
            path,
            params=params,
            json=json_body,
            headers=headers,
            timeout=UPSTREAM_TIMEOUT if timeout is None else timeout,
        )
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="Server Mem0 resmi tidak merespons (timeout).")
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Server Mem0 resmi tidak dapat dihubungi: {type(exc).__name__}",
        )
    if resp.status_code >= 400:
        detail = _extract_error_detail(resp)
        if resp.status_code in (401, 403):
            raise HTTPException(status_code=502, detail=f"Autentikasi gateway ke server resmi gagal: {detail}")
        if 400 <= resp.status_code < 500:
            raise HTTPException(status_code=resp.status_code, detail=detail)
        raise HTTPException(status_code=502, detail=f"Server Mem0 resmi error ({resp.status_code}): {detail}")
    if resp.status_code == 204 or not resp.content:
        return {}
    try:
        return resp.json()
    except ValueError:
        return resp.text


def _invalidate_config_summary() -> None:
    global _config_summary_cached_at
    with _config_summary_lock:
        _config_summary_cache.clear()
        _config_summary_cached_at = 0.0


def _upstream_config_summary(*, force: bool = False) -> Dict[str, Any]:
    global _config_summary_cached_at
    now = time.monotonic()
    if not force:
        with _config_summary_lock:
            if (
                _config_summary_cache
                and (now - _config_summary_cached_at) < CONFIG_CACHE_TTL
            ):
                return dict(_config_summary_cache)
    summary: Dict[str, Any] = {}
    try:
        cfg = _upstream("GET", "/configure", timeout=10)
    except HTTPException:
        # Upstream sementara gagal: pakai ringkasan terakhir yang masih valid
        # agar ping/stats/add tidak ikut gagal hanya karena metadata config.
        with _config_summary_lock:
            return dict(_config_summary_cache)
    if not isinstance(cfg, dict):
        return summary
    llm = cfg.get("llm") if isinstance(cfg.get("llm"), dict) else {}
    embedder = cfg.get("embedder") if isinstance(cfg.get("embedder"), dict) else {}
    vector = cfg.get("vector_store") if isinstance(cfg.get("vector_store"), dict) else {}
    llm_cfg = llm.get("config") if isinstance(llm.get("config"), dict) else {}
    emb_cfg = embedder.get("config") if isinstance(embedder.get("config"), dict) else {}
    vec_cfg = vector.get("config") if isinstance(vector.get("config"), dict) else {}
    if llm_cfg.get("model"):
        summary["llm_model"] = str(llm_cfg["model"])
    if emb_cfg.get("model"):
        summary["embedder_model"] = str(emb_cfg["model"])
    if vec_cfg.get("collection_name"):
        summary["collection"] = str(vec_cfg["collection_name"])
    if vec_cfg.get("embedding_model_dims") is not None:
        try:
            summary["embedding_dims"] = int(vec_cfg["embedding_model_dims"])
        except (TypeError, ValueError):
            pass
    with _config_summary_lock:
        _config_summary_cache.clear()
        _config_summary_cache.update(summary)
        _config_summary_cached_at = time.monotonic()
    return dict(summary)


# ---------------------------------------------------------------------------
# Normalisasi & helper memori
# ---------------------------------------------------------------------------

def _normalize_memory(item: Any) -> Dict[str, Any]:
    if not isinstance(item, dict):
        return {"id": "", "memory": ""}
    out = dict(item)
    md = out.get("metadata")
    if not isinstance(md, dict):
        md = {}
    # Promosikan field yang dipakai plugin/dashboard dari metadata ke top-level.
    app_id = md.get("app_id")
    if app_id and not out.get("app_id"):
        out["app_id"] = app_id
    source = md.get("source")
    if source and not out.get("source"):
        out["source"] = source
    categories = md.get("categories")
    if categories and not out.get("categories"):
        out["categories"] = categories
    return out


def _upstream_all_memories() -> List[Dict[str, Any]]:
    data = _upstream("GET", "/memories", params={"top_k": ALL_MEMORIES_LIMIT})
    raw = data.get("results", []) if isinstance(data, dict) else []
    if not isinstance(raw, list):
        return []
    return [_normalize_memory(item) for item in raw if isinstance(item, dict)]


def _sort_by_time_desc(items: Iterable[Dict[str, Any]]) -> List[Dict[str, Any]]:
    def key(item: Dict[str, Any]) -> str:
        return str(item.get("updated_at") or item.get("created_at") or "")

    return sorted(items, key=key, reverse=True)


def _flatten_memory(item: Dict[str, Any]) -> Dict[str, Any]:
    flat: Dict[str, Any] = {}
    md = item.get("metadata")
    if isinstance(md, dict):
        flat.update(md)
    for key, value in item.items():
        if key in ("metadata", "score_details"):
            continue
        if value is not None:
            flat[key] = value
    return flat


def _as_number(value: Any) -> Optional[float]:
    if isinstance(value, bool):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _match_condition(flat: Dict[str, Any], key: str, cond: Any) -> bool:
    value = flat.get(key)
    if isinstance(cond, dict):
        for op, target in cond.items():
            if op == "contains":
                if isinstance(value, list):
                    if not any(str(x) == str(target) or str(target) in str(x) for x in value):
                        return False
                elif value is None:
                    return False
                elif str(target).lower() not in str(value).lower():
                    # pgvector memakai substring case-sensitive; nilai teks tetap
                    # dianggap cocok bila substring persis ada.
                    if str(target) not in str(value):
                        return False
            elif op == "icontains":
                if isinstance(value, list):
                    if not any(str(target).lower() in str(x).lower() for x in value):
                        return False
                elif value is None or str(target).lower() not in str(value).lower():
                    return False
            elif op == "eq":
                if _as_number(value) is not None and _as_number(target) is not None:
                    if _as_number(value) != _as_number(target):
                        return False
                elif str(value) != str(target):
                    return False
            elif op == "ne":
                if _as_number(value) is not None and _as_number(target) is not None:
                    if _as_number(value) == _as_number(target):
                        return False
                elif str(value) == str(target):
                    return False
            elif op in ("gt", "gte", "lt", "lte"):
                left, right = _as_number(value), _as_number(target)
                if left is None or right is None:
                    return False
                if op == "gt" and not left > right:
                    return False
                if op == "gte" and not left >= right:
                    return False
                if op == "lt" and not left < right:
                    return False
                if op == "lte" and not left <= right:
                    return False
            elif op == "in":
                if not isinstance(target, list) or str(value) not in [str(x) for x in target]:
                    return False
            elif op == "nin":
                if isinstance(target, list) and str(value) in [str(x) for x in target]:
                    return False
            else:
                return False
        return True
    if cond == "*":
        return value is not None
    if isinstance(cond, list):
        return value is not None and str(value) in [str(x) for x in cond]
    if isinstance(cond, bool):
        return value is cond
    if value is None:
        return False
    left, right = _as_number(value), _as_number(cond)
    if left is not None and right is not None and isinstance(value, (int, float)) and not isinstance(value, bool):
        return left == right
    return str(value) == str(cond)


def _matches(flat: Dict[str, Any], flt: Any) -> bool:
    if not isinstance(flt, dict) or not flt:
        return True
    for key, value in flt.items():
        if key == "AND":
            if not isinstance(value, list) or not all(_matches(flat, item) for item in value):
                return False
        elif key == "OR":
            if not isinstance(value, list) or not any(_matches(flat, item) for item in value):
                return False
        elif key == "NOT":
            if isinstance(value, list) and any(_matches(flat, item) for item in value):
                return False
        elif key == "metadata" and isinstance(value, dict):
            for mk, mv in value.items():
                if not _match_condition(flat, mk, mv):
                    return False
        elif not _match_condition(flat, key, value):
            return False
    return True


def _extract_scope(body: Dict[str, Any]) -> Dict[str, str]:
    out: Dict[str, str] = {}
    for key in ("user_id", "agent_id", "run_id"):
        value = body.get(key)
        if isinstance(value, str) and value.strip():
            out[key] = value.strip()
    filters = body.get("filters")
    if isinstance(filters, dict):
        stack = [filters]
        while stack:
            node = stack.pop()
            if not isinstance(node, dict):
                continue
            for key in ("user_id", "agent_id", "run_id"):
                value = node.get(key)
                if key not in out and isinstance(value, str) and value.strip():
                    out[key] = value.strip()
            for op in ("AND", "OR", "NOT"):
                if isinstance(node.get(op), list):
                    stack.extend(item for item in node[op] if isinstance(item, dict))
    return out


def _clamp_limit(raw: Any, default: int = 200, maximum: int = 1000) -> int:
    try:
        val = int(raw)
    except (TypeError, ValueError):
        val = default
    return max(1, min(maximum, val))


def _facets(items: List[Dict[str, Any]], key: str) -> List[Dict[str, Any]]:
    counter = Counter(str(item[key]) for item in items if item.get(key))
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


def _set_event(event_id: str, payload: Dict[str, Any]) -> None:
    with _events_lock:
        _events[event_id] = payload
        if len(_events) > _MAX_EVENTS:
            for old_key in list(_events.keys()):
                if len(_events) <= _MAX_EVENTS:
                    break
                if old_key != event_id and _events.get(old_key, {}).get("status") != "PENDING":
                    _events.pop(old_key, None)


def _remember_event(event_id: str, results: List[Any]) -> None:
    _set_event(event_id, {"id": event_id, "status": "SUCCEEDED", "results": results})


# ---------------------------------------------------------------------------
# Filter Platform -> DNF untuk /search OSS
# ---------------------------------------------------------------------------

_ENTITY_KEYS = ("user_id", "agent_id", "run_id")
_OP_KEYS = {"eq", "ne", "gt", "gte", "lt", "lte", "in", "nin", "contains", "icontains"}


def _merge_condition(left: Any, right: Any) -> Any:
    if left == right:
        return left
    if isinstance(left, dict) and isinstance(right, dict):
        merged = dict(left)
        merged.update(right)
        return merged
    if isinstance(left, dict) and not isinstance(right, dict):
        if "eq" in left and str(left["eq"]) != str(right):
            return None
        merged = dict(left)
        merged.setdefault("eq", right)
        return merged
    if not isinstance(left, dict) and isinstance(right, dict):
        if "eq" in right and str(right["eq"]) != str(left):
            return None
        merged = dict(right)
        merged.setdefault("eq", left)
        return merged
    return None


def _merge_clause(left: Dict[str, Any], right: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    merged = dict(left)
    for key, value in right.items():
        if key in merged:
            cond = _merge_condition(merged[key], value)
            if cond is None:
                return None
            merged[key] = cond
        else:
            merged[key] = value
    return merged


def _cross_and(left: List[Dict[str, Any]], right: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for a in left:
        for b in right:
            merged = _merge_clause(a, b)
            if merged is not None:
                out.append(merged)
    return out


def _to_dnf(node: Any) -> List[Dict[str, Any]]:
    """Ubah filter bergaya Platform menjadi daftar klausa AND datar (DNF).

    Operator logika OR didistribusikan menjadi beberapa klausa; NOT tidak
    didorong ke server dan ditegakkan oleh post-filter ``_matches``.
    Field ``metadata`` yang bersarang diangkat ke level atas karena payload
    pgvector menyimpan metadata secara datar.
    """
    if not isinstance(node, dict) or not node:
        return [{}]
    clauses: List[Dict[str, Any]] = [{}]
    for key, value in node.items():
        if key == "AND" and isinstance(value, list):
            for item in value:
                clauses = _cross_and(clauses, _to_dnf(item))
        elif key == "OR" and isinstance(value, list):
            sub: List[Dict[str, Any]] = []
            for item in value:
                sub.extend(_to_dnf(item))
            clauses = _cross_and(clauses, sub)
        elif key == "NOT":
            # Ditegakkan oleh post-filter berbasis filter asli.
            continue
        elif key == "metadata" and isinstance(value, dict):
            clauses = _cross_and(clauses, _to_dnf(value))
        else:
            next_clauses: List[Dict[str, Any]] = []
            for clause in clauses:
                merged = _merge_clause(clause, {key: value})
                if merged is not None:
                    next_clauses.append(merged)
            clauses = next_clauses
        if not clauses:
            break
    return clauses


def _clause_has_entity(clause: Dict[str, Any]) -> bool:
    for key in _ENTITY_KEYS:
        value = clause.get(key)
        if isinstance(value, str) and value.strip():
            return True
    return False


def _expand_clause_scope(clause: Dict[str, Any], all_items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Pastikan setiap klausa punya minimal satu entity key (syarat Memory.search OSS)."""
    if _clause_has_entity(clause):
        return [clause]
    users: set[str] = set()
    agents: set[str] = set()
    runs: set[str] = set()
    for item in all_items:
        if item.get("user_id"):
            users.add(str(item["user_id"]))
        elif item.get("agent_id"):
            agents.add(str(item["agent_id"]))
        elif item.get("run_id"):
            runs.add(str(item["run_id"]))
    expanded = [{**clause, "user_id": u} for u in sorted(users)]
    expanded += [{**clause, "agent_id": a} for a in sorted(agents)]
    expanded += [{**clause, "run_id": r} for r in sorted(runs)]
    return expanded


def _search_once(clause: Dict[str, Any], query: str, top_k: int, threshold: Any, explain: bool, show_expired: bool) -> List[Dict[str, Any]]:
    payload: Dict[str, Any] = {"query": query, "filters": clause, "top_k": top_k}
    if threshold is not None:
        payload["threshold"] = threshold
    if explain:
        payload["explain"] = True
    if show_expired:
        payload["show_expired"] = True
    res = _upstream("POST", "/search", json_body=payload)
    if isinstance(res, dict):
        results = res.get("results")
        if isinstance(results, list):
            return results
    if isinstance(res, list):
        return res
    return []


def _platform_search(body: Dict[str, Any]) -> Dict[str, Any]:
    query = str(body.get("query") or "").strip()
    if not query:
        return {"results": []}
    top_k = _clamp_limit(body.get("top_k") or body.get("limit") or 10, default=10, maximum=100)
    threshold = body.get("threshold")
    if threshold is not None:
        try:
            threshold = float(threshold)
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="threshold harus berupa angka.")
        if threshold < 0 or threshold > 1:
            raise HTTPException(status_code=400, detail="threshold harus di antara 0 dan 1.")
    explain = bool(body.get("explain"))
    show_expired = bool(body.get("show_expired"))

    raw_filters = body.get("filters")
    filters: Dict[str, Any] = raw_filters if isinstance(raw_filters, dict) else {}
    scope_clauses: List[Dict[str, Any]] = []
    for key in ("user_id", "agent_id", "run_id", "app_id"):
        value = body.get(key)
        if isinstance(value, str) and value.strip():
            scope_clauses.append({key: value.strip()})
    if scope_clauses:
        combined = [filters] + scope_clauses if filters else scope_clauses
        raw_combined: Dict[str, Any] = combined[0] if len(combined) == 1 else {"AND": combined}
    else:
        raw_combined = filters
    original_filters = _canonicalize_filters(raw_combined)

    dnf = _to_dnf(original_filters)
    if not dnf:
        return {"results": []}

    clauses: List[Dict[str, Any]] = []
    all_items_cache: Optional[List[Dict[str, Any]]] = None
    for clause in dnf:
        if _clause_has_entity(clause):
            clauses.append(clause)
        else:
            if all_items_cache is None:
                all_items_cache = _upstream_all_memories()
            clauses.extend(_expand_clause_scope(clause, all_items_cache))

    # dedupe klausa identik
    unique: List[Dict[str, Any]] = []
    seen: set[str] = set()
    for clause in clauses:
        sig = json.dumps(clause, sort_keys=True, ensure_ascii=False, default=str)
        if sig not in seen:
            seen.add(sig)
            unique.append(clause)
    if not unique:
        return {"results": []}

    merged: Dict[str, Dict[str, Any]] = {}
    order: List[str] = []
    errors: List[HTTPException] = []

    def run(clause: Dict[str, Any]) -> List[Dict[str, Any]]:
        return _search_once(clause, query, top_k, threshold, explain, show_expired)

    if len(unique) == 1:
        batches = [run(unique[0])]
    else:
        batches = []
        with concurrent.futures.ThreadPoolExecutor(max_workers=min(4, len(unique))) as pool:
            futures = [pool.submit(run, clause) for clause in unique]
            for fut in futures:
                try:
                    batches.append(fut.result())
                except HTTPException as exc:
                    errors.append(exc)
    if errors and not batches:
        raise errors[0]
    for batch in batches:
        for item in batch:
            if not isinstance(item, dict):
                continue
            norm = _normalize_memory(item)
            mid = str(norm.get("id") or "")
            if not mid:
                continue
            score = _as_number(norm.get("score")) or 0.0
            if mid in merged:
                old_score = _as_number(merged[mid].get("score")) or 0.0
                if score > old_score:
                    merged[mid] = norm
            else:
                merged[mid] = norm
                order.append(mid)

    results = [merged[mid] for mid in order]
    # Post-filter memakai filter asli (menegakkan NOT, metadata, OR, dsb.)
    if original_filters:
        results = [m for m in results if _matches(_flatten_memory(m), original_filters)]
    results.sort(key=lambda m: (_as_number(m.get("score")) or 0.0), reverse=True)
    return {"results": results[:top_k]}


# ---------------------------------------------------------------------------
# Route gateway
# ---------------------------------------------------------------------------

@app.get("/health")
def health():
    upstream_ok = False
    try:
        resp = _client.get("/auth/setup-status", timeout=4.0)
        upstream_ok = resp.status_code == 200
    except Exception:
        upstream_ok = False
    return {
        "status": "ok" if upstream_ok else "degraded",
        "backend": "mem0-oss-official",
        "version": "2.2.1",
        "upstream": upstream_ok,
    }


@app.get("/v1/ping/", dependencies=[Depends(verify_auth)])
def ping():
    summary = _upstream_config_summary()
    return {
        "status": "ok",
        "backend": "mem0-oss-official",
        "version": "2.2.1",
        "keys": 1,
        "models": [summary["llm_model"]] if summary.get("llm_model") else [],
        "embedder": summary.get("embedder_model"),
        "embedding_dims": summary.get("embedding_dims"),
    }


@app.get("/v1/event/{event_id}/", dependencies=[Depends(verify_auth)])
def event_status(event_id: str):
    with _events_lock:
        event = _events.get(event_id)
        if event is not None:
            return dict(event)
    return {"id": event_id, "status": "SUCCEEDED", "results": []}


@app.get("/v1/stats/", dependencies=[Depends(verify_auth)])
def stats():
    items = _upstream_all_memories()
    latest = None
    if items:
        latest = _sort_by_time_desc(items)[0].get("updated_at") or _sort_by_time_desc(items)[0].get("created_at")
    summary = _upstream_config_summary()
    return {
        "total": len(items),
        "sampled": len(items),
        "users": _facets(items, "user_id"),
        "apps": _facets(items, "app_id"),
        "agents": _facets(items, "agent_id"),
        "runs": _facets(items, "run_id"),
        "latest_at": latest,
        "models": [summary["llm_model"]] if summary.get("llm_model") else [],
        "keys": 1,
        "backend": "mem0-oss-official",
        "version": "2.2.1",
        "collection": summary.get("collection") or "memories",
        "embedder": summary.get("embedder_model") or "models/gemini-embedding-001",
        "embedding_dims": summary.get("embedding_dims") or 768,
    }


@app.get("/v1/history/", dependencies=[Depends(verify_auth)])
def history(limit: int = Query(20, ge=1, le=100)):
    results = _recent_history(limit)
    return {"count": len(results), "results": results}


@app.get("/v1/requests/", dependencies=[Depends(verify_auth)])
def request_logs(limit: int = Query(50, ge=1, le=200)):
    """Recent API request logs untuk agent/desktop tanpa JWT dashboard.

    Upstream `/requests` hanya menerima admin JWT; gateway memanggilnya dengan
    API key upstream lalu membungkus hasil dengan bentuk paginasi yang sama
    seperti `/v1/memories/` dan `/v1/entities/`.
    """
    res = _upstream("GET", "/requests", params={"limit": limit})
    items = res if isinstance(res, list) else (
        res.get("results", []) if isinstance(res, dict) else []
    )
    results = [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []
    return {
        "count": len(results),
        "total": len(results),
        "limit": limit,
        "results": results,
    }


@app.post("/v3/memories/add/", dependencies=[Depends(verify_auth)])
@app.post("/v1/memories/", dependencies=[Depends(verify_auth)])
def add_memories(body: Dict[str, Any], request: Request):
    messages = body.get("messages")
    if messages is None and isinstance(body.get("text"), str):
        messages = body["text"]
    if isinstance(messages, str):
        messages = [{"role": "user", "content": messages}]
    if isinstance(messages, dict):
        messages = [messages]
    if not isinstance(messages, list) or not messages:
        raise HTTPException(status_code=400, detail="messages is required")
    clean_messages: List[Dict[str, str]] = []
    for msg in messages:
        if not isinstance(msg, dict):
            continue
        role = str(msg.get("role") or "user")
        content = msg.get("content")
        if not isinstance(content, str) or not content.strip():
            continue
        item = {"role": role, "content": content}
        if isinstance(msg.get("name"), str) and msg["name"].strip():
            item["name"] = msg["name"].strip()
        clean_messages.append(item)
    if not clean_messages:
        raise HTTPException(status_code=400, detail="messages is required")

    raw_scope = _extract_scope(body)
    if not raw_scope:
        raise HTTPException(status_code=400, detail="One of user_id, agent_id, run_id is required")

    metadata: Dict[str, Any] = {}
    if isinstance(body.get("metadata"), dict):
        metadata.update(body["metadata"])
    for key in ("app_id", "source"):
        value = body.get(key)
        if isinstance(value, str) and value.strip():
            metadata.setdefault(key, value.strip())
    _ensure_metadata_kind(clean_messages, metadata)

    # Normalisasi scope: user -> nama orang, app -> nama proyek, agent -> harness,
    # run -> label pekerjaan. ID sesi asli tetap disimpan di metadata.session_id.
    raw_app = metadata.get("app_id")
    app_id = _alias_app(raw_app) if isinstance(raw_app, str) and raw_app.strip() else WORKSPACE_APP_ID
    harness = _harness_from_request(request, metadata, body)

    existing_session = metadata.get("session_id") if isinstance(metadata.get("session_id"), str) else ""
    raw_run = raw_scope.get("run_id")
    run_value = raw_run.strip() if isinstance(raw_run, str) and raw_run.strip() else ""
    if run_value and _is_session_id(run_value):
        run_id = app_id
        session_id = run_value
    elif run_value:
        run_id = run_value
        session_id = existing_session
    else:
        run_id = app_id
        session_id = existing_session

    scope: Dict[str, str] = {}
    raw_user = raw_scope.get("user_id")
    if raw_user:
        scope["user_id"] = str(_alias_user(raw_user))
    scope["agent_id"] = _canonical_agent_id(raw_scope.get("agent_id"), harness)
    scope["run_id"] = run_id

    for key in ("user_id", "agent_id", "run_id", "app_id", "session_id"):
        metadata.pop(key, None)
    metadata["app_id"] = app_id
    if session_id and session_id.strip():
        metadata["session_id"] = session_id.strip()

    parts: List[str] = []
    for key in ("agent_custom_instructions", "custom_instructions"):
        value = body.get(key)
        if isinstance(value, str) and value.strip():
            parts.append(value.strip())
    prompt = "\n\n".join(parts) if parts else body.get("prompt")
    if not isinstance(prompt, str) or not prompt.strip():
        prompt = None

    payload: Dict[str, Any] = {"messages": clean_messages}
    payload.update(scope)
    payload["metadata"] = metadata
    payload["infer"] = infer = (
        body.get("infer", True) if isinstance(body.get("infer", True), bool) else True
    )
    if prompt:
        payload["prompt"] = prompt
    for key in ("expiration_date", "memory_type"):
        value = body.get(key)
        if value is not None:
            payload[key] = value

    summary = _upstream_config_summary()
    model_used = summary.get("llm_model")
    event_id = f"sync-{uuid.uuid4()}"

    if infer:
        # Platform /v3 add bersifat asinkron: kembalikan event_id segera, ekstraksi
        # LLM dijalankan di background agar klien (timeout 15 dtk) tidak timeout.
        _set_event(
            event_id,
            {"id": event_id, "status": "PENDING", "results": []},
        )

        def _worker() -> None:
            try:
                with _ADD_SEMAPHORE:
                    res = _upstream("POST", "/memories", json_body=payload)
                results = (
                    res.get("results", [])
                    if isinstance(res, dict)
                    else (res if isinstance(res, list) else [])
                )
                result_list = results if isinstance(results, list) else []
                event_payload: Dict[str, Any] = {
                    "id": event_id,
                    "status": "SUCCEEDED",
                    "results": result_list,
                }
                if model_used:
                    event_payload["model_used"] = model_used
                _set_event(event_id, event_payload)
            except HTTPException as exc:
                _set_event(
                    event_id,
                    {
                        "id": event_id,
                        "status": "FAILED",
                        "results": [],
                        "error": _sanitize_detail(exc.detail),
                    },
                )
            except Exception as exc:  # pragma: no cover - pengaman thread
                _set_event(
                    event_id,
                    {
                        "id": event_id,
                        "status": "FAILED",
                        "results": [],
                        "error": f"{type(exc).__name__}: {exc}"[:300],
                    },
                )

        threading.Thread(target=_worker, name=f"mem0-add-{event_id[-8:]}", daemon=True).start()
        out: Dict[str, Any] = {"event_id": event_id, "status": "PENDING", "results": []}
        if model_used:
            out["model_used"] = model_used
        return out

    res = _upstream("POST", "/memories", json_body=payload)
    results = res.get("results", []) if isinstance(res, dict) else (res if isinstance(res, list) else [])
    result_list = results if isinstance(results, list) else []
    _remember_event(event_id, result_list)
    out = {
        "event_id": event_id,
        "status": "SUCCEEDED",
        "results": result_list,
    }
    if model_used:
        out["model_used"] = model_used
    return out


@app.post("/v3/memories/search/", dependencies=[Depends(verify_auth)])
@app.post("/v2/memories/search/", dependencies=[Depends(verify_auth)])
@app.post("/v1/memories/search/", dependencies=[Depends(verify_auth)])
def search_memories(body: Dict[str, Any]):
    return _platform_search(body)


@app.post("/search")
async def search_memories_compat(request: Request):
    """`/search` melayani dua audiens.

    - Klien Platform/gateway memakai API token gateway -> pencarian ternormalisasi.
    - Dashboard/admin official memakai JWT Bearer -> diteruskan ke upstream resmi
      agar endpoint REST `/search` resmi tetap berfungsi lewat gateway publik.
    """
    token = _request_api_token(request)
    if token and hmac.compare_digest(token, API_TOKEN):
        try:
            body = await request.json()
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid JSON body")
        if not isinstance(body, dict):
            raise HTTPException(status_code=422, detail="JSON object body required")
        return _platform_search(body)
    return await official_passthrough("search", request)


@app.post("/v3/memories/", dependencies=[Depends(verify_auth)])
@app.post("/v2/memories/", dependencies=[Depends(verify_auth)])
@app.get("/v1/memories/", dependencies=[Depends(verify_auth)])
def list_memories(request: Request, body: Optional[Dict[str, Any]] = Body(default=None)):
    b = body if isinstance(body, dict) else {}
    filters: Dict[str, Any] = b.get("filters") if isinstance(b.get("filters"), dict) else {}
    for key in ("user_id", "agent_id", "run_id", "app_id"):
        if not filters.get(key) and isinstance(b.get(key), str) and b[key].strip():
            filters = {"AND": [filters, {key: b[key].strip()}]} if filters else {key: b[key].strip()}
        value = request.query_params.get(key)
        if isinstance(value, str) and value.strip():
            filters = {"AND": [filters, {key: value.strip()}]} if filters else {key: value.strip()}
    if filters:
        filters = _canonicalize_filters(filters)

    page = 1
    try:
        page = max(1, int(request.query_params.get("page") or 1))
    except (TypeError, ValueError):
        page = 1
    page_size: Optional[int] = None
    raw_page_size = request.query_params.get("page_size")
    if raw_page_size is not None:
        page_size = _clamp_limit(raw_page_size, default=100, maximum=100)
    limit = _clamp_limit(
        request.query_params.get("limit")
        or request.query_params.get("top_k")
        or b.get("limit")
        or b.get("top_k")
        or (page_size or 200),
        default=200,
        maximum=1000,
    )

    all_items = _upstream_all_memories()
    if filters:
        matched = [m for m in all_items if _matches(_flatten_memory(m), filters)]
    else:
        matched = all_items
    matched = _sort_by_time_desc(matched)
    total = len(matched)
    if page_size is not None:
        start = (page - 1) * page_size
        sliced = matched[start : start + page_size]
        has_next = start + page_size < total
        return {
            "count": len(sliced),
            "total": total,
            "next": page + 1 if has_next else None,
            "previous": page - 1 if page > 1 else None,
            "results": sliced,
        }
    results = matched[:limit]
    return {
        "count": len(results),
        "total": total,
        "next": None,
        "previous": None,
        "results": results,
    }


@app.get("/v1/memories/{memory_id}/", dependencies=[Depends(verify_auth)])
def get_memory(memory_id: str):
    res = _upstream("GET", f"/memories/{memory_id}")
    if res is None or res == {}:
        raise HTTPException(status_code=404, detail="Memory not found")
    return _normalize_memory(res)


@app.get("/v1/memories/{memory_id}/history/", dependencies=[Depends(verify_auth)])
@app.get("/v1/memories/{memory_id}/history", dependencies=[Depends(verify_auth)])
def memory_history(memory_id: str):
    return _upstream("GET", f"/memories/{memory_id}/history")


@app.put("/v1/memories/{memory_id}/", dependencies=[Depends(verify_auth)])
def update_memory(memory_id: str, body: Dict[str, Any]):
    payload: Dict[str, Any] = {}
    text = body.get("text") if body.get("text") is not None else body.get("memory")
    if text is None:
        text = body.get("data")
    if text is not None:
        if not isinstance(text, str) or not text.strip():
            raise HTTPException(status_code=400, detail="text must be non-empty")
        payload["text"] = text
    if isinstance(body.get("metadata"), dict):
        md = dict(body["metadata"])
        if isinstance(md.get("app_id"), str) and md["app_id"].strip():
            md["app_id"] = _alias_app(md["app_id"])
        payload["metadata"] = md
    if "expiration_date" in body:
        payload["expiration_date"] = body.get("expiration_date")
    if not payload:
        raise HTTPException(status_code=400, detail="At least one of text, metadata, or expiration_date is required")
    return _upstream("PUT", f"/memories/{memory_id}", json_body=payload)


@app.delete("/v1/memories/{memory_id}/", dependencies=[Depends(verify_auth)])
def delete_memory(memory_id: str):
    res = _upstream("DELETE", f"/memories/{memory_id}")
    message = res.get("message") if isinstance(res, dict) else None
    return {"message": message or "Memory deleted successfully"}


@app.delete("/v1/memories/", dependencies=[Depends(verify_auth)])
def delete_all_memories(request: Request):
    params: Dict[str, str] = {}
    for key in ("user_id", "agent_id", "run_id"):
        value = request.query_params.get(key)
        if value and value != "*":
            value = value.strip()
            if key == "user_id":
                value = str(_alias_user(value))
            elif key == "agent_id":
                value = AGENT_ID_ALIASES.get(value, value)
            params[key] = value
    if not params:
        raise HTTPException(status_code=400, detail="One of user_id, agent_id, run_id is required")
    _upstream("DELETE", "/memories", params=params)
    return {"message": "Memories deleted successfully"}


@app.get("/v1/entities/", dependencies=[Depends(verify_auth)])
@app.get("/v2/entities/", dependencies=[Depends(verify_auth)])
def list_entities(request: Request):
    res = _upstream("GET", "/entities")
    raw = res if isinstance(res, list) else (res.get("results") if isinstance(res, dict) else [])
    results: List[Dict[str, Any]] = []
    for item in raw or []:
        if not isinstance(item, dict):
            continue
        entity_id = item.get("id")
        if not entity_id:
            continue
        total_memories = item.get("total_memories")
        results.append(
            {
                "id": entity_id,
                "name": entity_id,
                "type": item.get("type"),
                "total_memories": total_memories,
                "totalMemories": total_memories,
                "created_at": item.get("created_at"),
                "updated_at": item.get("updated_at"),
            }
        )
    total = len(results)
    raw_page = request.query_params.get("page")
    try:
        page = max(1, int(raw_page or 1))
    except (TypeError, ValueError):
        page = 1
    raw_page_size = request.query_params.get("page_size")
    if raw_page_size is None:
        return {"count": total, "total": total, "next": None, "previous": None, "results": results}
    page_size = _clamp_limit(raw_page_size, default=50, maximum=100)
    start = (page - 1) * page_size
    sliced = results[start : start + page_size]
    return {
        "count": len(sliced),
        "total": total,
        "next": page + 1 if start + page_size < total else None,
        "previous": page - 1 if page > 1 else None,
        "results": sliced,
    }


@app.delete("/v1/entities/{entity_type}/{entity_id}/", dependencies=[Depends(verify_auth)])
@app.delete("/v2/entities/{entity_type}/{entity_id}/", dependencies=[Depends(verify_auth)])
def delete_entity(entity_type: str, entity_id: str):
    etype = entity_type.strip().lower()
    eid = entity_id.strip()
    if not eid:
        raise HTTPException(status_code=400, detail="entity_id is required")
    if etype == "app":
        eid = _alias_app(eid)
    elif etype == "user":
        eid = str(_alias_user(eid))
    elif etype == "agent":
        eid = AGENT_ID_ALIASES.get(eid, eid)
    if etype == "app":
        # Server resmi tidak memodelkan app_id sebagai entity; hapus memori ber-metadata app_id tsb.
        items = _upstream_all_memories()
        victims = [
            m
            for m in items
            if str(((m.get("metadata") or {}).get("app_id")) or "") == eid
        ]
        for victim in victims:
            mid = victim.get("id")
            if mid:
                _upstream("DELETE", f"/memories/{mid}")
        return {"message": "Entity deleted", "deleted": len(victims)}
    if etype not in ("user", "agent", "run"):
        raise HTTPException(
            status_code=400,
            detail="entity_type harus salah satu dari user, agent, app, run",
        )
    try:
        _upstream("DELETE", f"/entities/{etype}/{eid}")
    except HTTPException as exc:
        if exc.status_code != 404:
            raise
    return {"message": "Entity deleted"}


@app.api_route(
    "/{full_path:path}",
    methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"],
)
async def official_passthrough(full_path: str, request: Request):
    """Teruskan endpoint asli Mem0 OSS (auth, api-keys, requests, configure,
    memories native, entities) tanpa mengubah status/header agar dashboard
    resmi dan klien API resmi bekerja di belakang gateway."""
    target = f"/{full_path}"
    if request.url.query:
        target = f"{target}?{request.url.query}"
    headers: Dict[str, str] = {}
    for key, value in request.headers.items():
        if key.lower() in _HOP_BY_HOP_HEADERS:
            continue
        headers[key] = value
    body = await request.body()
    if request.method == "POST" and full_path.strip("/") == "memories" and body:
        try:
            parsed_body = json.loads(body)
        except Exception:
            parsed_body = None
        if isinstance(parsed_body, dict) and _message_body_kind(parsed_body):
            body = json.dumps(parsed_body, ensure_ascii=False).encode("utf-8")

    def _call() -> httpx.Response:
        return _client.request(
            request.method,
            target,
            content=body if body else None,
            headers=headers,
            timeout=UPSTREAM_TIMEOUT,
        )

    try:
        resp = await asyncio.to_thread(_call)
    except httpx.TimeoutException:
        return JSONResponse({"detail": "Server Mem0 resmi tidak merespons (timeout)."}, status_code=504)
    except httpx.HTTPError as exc:
        return JSONResponse(
            {"detail": f"Server Mem0 resmi tidak dapat dihubungi: {type(exc).__name__}"},
            status_code=502,
        )
    response_headers: Dict[str, str] = {}
    for key, value in resp.headers.items():
        if key.lower() in {"content-length", "content-encoding", "transfer-encoding", "connection"}:
            continue
        response_headers[key] = value
    if (
        request.method == "POST"
        and full_path.strip("/") == "configure"
        and 200 <= resp.status_code < 300
    ):
        _invalidate_config_summary()
    return Response(content=resp.content, status_code=resp.status_code, headers=response_headers)
