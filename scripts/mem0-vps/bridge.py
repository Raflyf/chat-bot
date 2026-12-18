#!/usr/bin/env python3
"""Jembatan exec untuk Mem0 OSS di VPS InstaBox.

Dipakai sebagai fallback ketika URL port publik InstaBox sedang 404
("This URL is not published"). Dipanggil dari server Next.js lewat
POST /v1/machines/{name-or-id}/exec dengan argv (tanpa shell):

    python3 /data/mem0/bridge.py <METHOD> <PATH> [JSON_BODY]

Membaca MEM0_SERVER_API_KEY dari /data/mem0/mem0.env, memanggil FastAPI
lokal http://127.0.0.1:8000, lalu mencetak envelope JSON ke stdout:
    {"status": <http_status>, "body": <parsed_json_or_string>}
Selalu exit 0 untuk respons HTTP yang valid agar status HTTP asli tidak
terpotong batas 8-bit exit code.
"""
import json
import os
import sys
import urllib.error
import urllib.request

ENV_PATH = os.environ.get("MEM0_BRIDGE_ENV", "/data/mem0/mem0.env")
BASE_URL = os.environ.get("MEM0_BRIDGE_BASE", "http://127.0.0.1:8000")


def _load_env() -> None:
    try:
        with open(ENV_PATH, "r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))
    except OSError:
        pass


def main() -> int:
    if len(sys.argv) < 3:
        print(json.dumps({"status": 400, "body": {"detail": "usage: bridge.py METHOD PATH [JSON]"}}))
        return 0
    method = sys.argv[1].upper()
    path = sys.argv[2]
    if not path.startswith("/"):
        print(json.dumps({"status": 400, "body": {"detail": "path must start with /"}}))
        return 0
    if method not in ("GET", "POST", "PUT", "DELETE"):
        print(json.dumps({"status": 405, "body": {"detail": "method not allowed"}}))
        return 0

    raw_body = sys.argv[3].encode("utf-8") if len(sys.argv) > 3 and sys.argv[3] else None
    _load_env()
    token = os.environ.get("MEM0_SERVER_API_KEY", "")
    headers = {"Authorization": f"Token {token}", "Accept": "application/json"}
    if raw_body is not None:
        headers["Content-Type"] = "application/json"

    req = urllib.request.Request(BASE_URL + path, data=raw_body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=40) as resp:
            status = resp.status
            data = resp.read()
    except urllib.error.HTTPError as exc:
        status = exc.code
        data = exc.read()
    except Exception as exc:  # noqa: BLE001
        print(json.dumps({"status": 502, "body": {"detail": f"bridge error: {exc}"}}))
        return 0

    text = data.decode("utf-8", errors="replace")
    try:
        body = json.loads(text) if text else None
    except json.JSONDecodeError:
        body = text
    print(json.dumps({"status": status, "body": body}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
