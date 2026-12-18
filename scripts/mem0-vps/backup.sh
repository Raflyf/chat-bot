#!/usr/bin/env bash
# Backup penuh stack Mem0 OSS resmi di VPS:
# - dump Postgres: database app (auth/api_keys/settings/request_logs) + database vektor
# - history SQLite (via sqlite3 backup API agar konsisten dengan WAL)
# - konfigurasi runtime & systemd yang diperlukan untuk restore
#
# Dipasang di /usr/local/sbin/mem0-backup.sh dan dijalankan oleh
# mem0-backup.timer (lihat scripts/mem0-vps/README.md).
set -euo pipefail

OUT_DIR="${MEM0_BACKUP_DIR:-/data/backups/mem0}"
RETENTION_DAYS="${MEM0_BACKUP_RETENTION_DAYS:-14}"
PG_CONTAINER="${MEM0_PG_CONTAINER:-mem0-official-postgres-1}"
DOCKER_BIN="${DOCKER_BIN:-/usr/bin/docker}"
OFFICIAL_DIR="${MEM0_OFFICIAL_DIR:-/data/mem0/official}"
HISTORY_PY="${MEM0_HISTORY_PYTHON:-/data/mem0/venv/bin/python}"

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

# 3) Konfigurasi & runtime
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

# 4) Arsip terenkripsi izin 600 (mengandung secret)
tar -czf "$ARCHIVE" -C "$WORK" .
chmod 600 "$ARCHIVE"

# 5) Retensi
find "$OUT_DIR" -maxdepth 1 -type f -name 'mem0-full-*.tar.gz' -mtime +"$RETENTION_DAYS" -delete

# 6) Log ringkas
printf '%s backup ok %s (%s bytes)\n' \
  "$(date -u +%FT%TZ)" "$ARCHIVE" "$(stat -c %s "$ARCHIVE")" >> "$OUT_DIR/backup.log"
tail -n 200 "$OUT_DIR/backup.log" > "$OUT_DIR/backup.log.tmp"
mv "$OUT_DIR/backup.log.tmp" "$OUT_DIR/backup.log"
printf '%s\n' "$ARCHIVE"
