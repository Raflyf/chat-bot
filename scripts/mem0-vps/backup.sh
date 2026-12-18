#!/usr/bin/env bash
# Backup penuh stack Mem0 OSS resmi di VPS:
# - dump Postgres: database app (auth/api_keys/settings/request_logs) + database vektor
# - history SQLite (via sqlite3 backup API agar konsisten dengan WAL)
# - konfigurasi runtime & systemd yang diperlukan untuk restore
# - offsite terenkripsi ke Supabase Storage bila /data/mem0/offsite.env ada
#
# Dipasang di /usr/local/sbin/mem0-backup.sh dan dijalankan oleh
# mem0-backup.timer (lihat docs/MEM0_VPS.md).
set -euo pipefail

OUT_DIR="${MEM0_BACKUP_DIR:-/data/backups/mem0}"
RETENTION_DAYS="${MEM0_BACKUP_RETENTION_DAYS:-14}"
PG_CONTAINER="${MEM0_PG_CONTAINER:-mem0-official-postgres-1}"
DOCKER_BIN="${DOCKER_BIN:-/usr/bin/docker}"
OFFICIAL_DIR="${MEM0_OFFICIAL_DIR:-/data/mem0/official}"
HISTORY_PY="${MEM0_HISTORY_PYTHON:-/data/mem0/venv/bin/python}"
OFFSITE_ENV="${MEM0_OFFSITE_ENV:-/data/mem0/offsite.env}"
PY_BIN="${MEM0_PYTHON:-/data/mem0/venv/bin/python}"

TS="$(date -u +%Y%m%d-%H%M%S)"
WORK="$(mktemp -d)"
ARCHIVE="$OUT_DIR/mem0-full-$TS.tar.gz"
mkdir -p "$OUT_DIR"
trap 'rm -rf "$WORK"' EXIT

umask 077

# 1) Postgres dumps (format custom, bisa di-restore pg_restore)
"$DOCKER_BIN" exec "$PG_CONTAINER" pg_dump -U postgres -Fc -d mem0_app > "$WORK/mem0_app.dump"
"$DOCKER_BIN" exec "$PG_CONTAINER" pg_dump -U postgres -Fc -d postgres > "$WORK/postgres.dump"

# 2) History SQLite memakai backup API (aman terhadap WAL)
if [ -f "$OFFICIAL_DIR/history/history.db" ] && [ -x "$HISTORY_PY" ]; then
  "$HISTORY_PY" - "$WORK/history.db" <<'PY'
import sqlite3
import sys

src = sqlite3.connect("/data/mem0/official/history/history.db", timeout=10)
dst = sqlite3.connect(sys.argv[1])
try:
    src.backup(dst)
finally:
    dst.close()
    src.close()
PY
fi

# 3) Konfigurasi & runtime (offsite.env sengaja TIDAK dimasukkan ke arsip)
for src in \
  "$OFFICIAL_DIR/.env" \
  "$OFFICIAL_DIR/docker-compose.yml" \
  "$OFFICIAL_DIR/Dockerfile" \
  "$OFFICIAL_DIR/admin-credentials.txt" \
  "/data/mem0/mem0.env" \
  "/data/mem0/server.py" \
  "/data/mem0/llm_proxy.py" \
  "/etc/systemd/system/mem0-server.service"; do
  if [ -f "$src" ]; then
    cp -a "$src" "$WORK/$(basename "$src")"
  fi
done

# 4) Arsip lokal (mengandung secret, izin 600)
tar -czf "$ARCHIVE" -C "$WORK" .
chmod 600 "$ARCHIVE"
ARCHIVE_SHA="$(sha256sum "$ARCHIVE" | awk '{print $1}')"

# 5) Retensi lokal
find "$OUT_DIR" -maxdepth 1 -type f -name 'mem0-full-*.tar.gz' -mtime +"$RETENTION_DAYS" -delete

# 6) Offsite terenkripsi ke Supabase Storage (opsional)
OFFSITE_STATUS="skipped"
OFFSITE_DETAIL="config $OFFSITE_ENV tidak ada"
OFFSITE_RC=0
if [ -f "$OFFSITE_ENV" ]; then
  set +e
  if "$PY_BIN" - "$ARCHIVE" "$OFFSITE_ENV" > "$WORK/offsite.out" 2> "$WORK/offsite.err" <<'PY'
import datetime
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request

archive, env_path = sys.argv[1], sys.argv[2]
env = {}
with open(env_path, encoding="utf-8") as fh:
    for line in fh:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip().strip('"').strip("'")


def need(key):
    value = env.get(key, "")
    if not value:
        raise SystemExit(f"offsite.env: {key} kosong/tidak ada")
    return value


base = need("SUPABASE_URL").rstrip("/")
service_key = need("SUPABASE_SERVICE_KEY")
passphrase = need("MEM0_BACKUP_PASSPHRASE")
bucket = env.get("SUPABASE_BUCKET", "backups")
prefix = env.get("SUPABASE_PREFIX", "mem0/").strip("/")
prefix = (prefix + "/") if prefix else ""
keep_days = int(env.get("MEM0_OFFSITE_RETENTION_DAYS", "30"))

name = os.path.basename(archive) + ".enc"
object_path = urllib.parse.quote(prefix + name, safe="/")
auth = {
    "apikey": service_key,
    "Authorization": "Bearer " + service_key,
}


def request(method, path, data=None, headers=None, timeout=120):
    req = urllib.request.Request(base + path, data=data, method=method)
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read()


with tempfile.TemporaryDirectory(prefix="mem0-offsite-") as work:
    enc_path = os.path.join(work, name)
    subprocess.run(
        [
            "openssl", "enc", "-aes-256-cbc", "-pbkdf2", "-iter", "200000",
            "-md", "sha256", "-salt",
            "-in", archive, "-out", enc_path,
            "-pass", "env:MEM0_BACKUP_PASSPHRASE",
        ],
        check=True,
        env={**os.environ, "MEM0_BACKUP_PASSPHRASE": passphrase},
        stdout=subprocess.DEVNULL,
    )
    with open(enc_path, "rb") as fh:
        blob = fh.read()
    sha = hashlib.sha256(blob).hexdigest()

    status, body = request(
        "POST",
        f"/storage/v1/object/{bucket}/{object_path}",
        data=blob,
        headers={**auth, "Content-Type": "application/octet-stream", "x-upsert": "true", "cache-control": "no-cache"},
    )
    if status not in (200, 201):
        raise SystemExit(f"upload gagal HTTP {status}: {body[:300]!r}")

    sidecar = f"{sha}  {name}\n".encode()
    status, body = request(
        "POST",
        f"/storage/v1/object/{bucket}/{urllib.parse.quote(prefix + name + '.sha256', safe='/')}",
        data=sidecar,
        headers={**auth, "Content-Type": "text/plain; charset=utf-8", "x-upsert": "true", "cache-control": "no-cache"},
        timeout=30,
    )
    if status not in (200, 201):
        raise SystemExit(f"upload checksum gagal HTTP {status}: {body[:300]!r}")

    def list_objects(offset):
        payload = json.dumps({
            "prefix": prefix,
            "limit": 100,
            "offset": offset,
            "sortBy": {"column": "name", "order": "asc"},
        }).encode()
        st, bd = request(
            "POST",
            f"/storage/v1/object/list/{bucket}",
            data=payload,
            headers={**auth, "Content-Type": "application/json"},
            timeout=30,
        )
        if st != 200:
            raise SystemExit(f"list gagal HTTP {st}: {bd[:300]!r}")
        return json.loads(bd)

    # Verifikasi objek benar-benar ada dan ukurannya cocok
    found = False
    offset = 0
    while True:
        items = list_objects(offset)
        for item in items:
            if item.get("name") == name and int((item.get("metadata") or {}).get("size") or -1) == len(blob):
                found = True
        if found or len(items) < 100:
            break
        offset += 100
    if not found:
        raise SystemExit("verifikasi gagal: objek tidak ditemukan di listing Supabase atau ukuran berbeda")

    # Retensi remote berdasarkan timestamp di nama file
    cutoff = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=keep_days)
    pattern = re.compile(r"^mem0-full-(\d{8}-\d{6})\.tar\.gz\.enc(?:\.sha256)?$")
    expired = []
    offset = 0
    while True:
        items = list_objects(offset)
        for item in items:
            match = pattern.match(item.get("name", ""))
            if not match:
                continue
            try:
                stamp = datetime.datetime.strptime(match.group(1), "%Y%m%d-%H%M%S").replace(tzinfo=datetime.timezone.utc)
            except ValueError:
                continue
            if stamp < cutoff:
                expired.append(prefix + item["name"])
        if len(items) < 100:
            break
        offset += 100

    pruned = 0
    for idx in range(0, len(expired), 50):
        payload = json.dumps({"prefixes": expired[idx:idx + 50]}).encode()
        st, bd = request(
            "DELETE",
            f"/storage/v1/object/{bucket}",
            data=payload,
            headers={**auth, "Content-Type": "application/json"},
            timeout=30,
        )
        if st in (200, 204):
            pruned += len(expired[idx:idx + 50])
        else:
            print(f"warning: prune remote HTTP {st}: {bd[:200]!r}", file=sys.stderr)

print(f"offsite ok path={prefix}{name} bytes={len(blob)} sha256={sha} pruned={pruned}")
PY
  then
    OFFSITE_STATUS="ok"
    OFFSITE_DETAIL="$(tail -n 1 "$WORK/offsite.out")"
  else
    OFFSITE_RC=1
    OFFSITE_STATUS="failed"
    OFFSITE_DETAIL="$(tail -n 3 "$WORK/offsite.err" 2>/dev/null | tr '\n' ' ' | cut -c1-400)"
  fi
  set -e
fi

# 7) Log ringkas
printf '%s backup ok %s (%s bytes) sha256=%s offsite=%s %s\n' \
  "$(date -u +%FT%TZ)" "$ARCHIVE" "$(stat -c %s "$ARCHIVE")" "$ARCHIVE_SHA" "$OFFSITE_STATUS" "$OFFSITE_DETAIL" >> "$OUT_DIR/backup.log"
tail -n 200 "$OUT_DIR/backup.log" > "$OUT_DIR/backup.log.tmp"
mv "$OUT_DIR/backup.log.tmp" "$OUT_DIR/backup.log"
printf '%s\n' "$ARCHIVE"
if [ "$OFFSITE_RC" -ne 0 ]; then
  printf 'offsite backup failed: %s\n' "$OFFSITE_DETAIL" >&2
  exit 1
fi
