#!/usr/bin/env python3
"""Kirim alert Telegram untuk kejadian operasional Mem0 VPS.

Dipakai oleh systemd (OnFailure=mem0-alert@<instance>.service) dan watchdog backup.
Konfigurasi ada di /data/mem0/alert.env (mode 0600, root:root):
  TELEGRAM_BOT_TOKEN=...
  OWNER_CHAT_ID=...
Script ini tidak pernah mencetak token/chat id ke stdout/stderr/log.
"""
import datetime
import json
import os
import socket
import sys
import urllib.error
import urllib.request

ENV_PATH = os.environ.get("MEM0_ALERT_ENV", "/data/mem0/alert.env")
LOG_PATH = os.environ.get("MEM0_ALERT_LOG", "/data/backups/mem0/alert.log")
BACKUP_LOG = "/data/backups/mem0/backup.log"
DRILL_LOG = "/data/backups/mem0/restore-drill.log"


def load_env(path):
    env = {}
    try:
        with open(path, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, value = line.split("=", 1)
                env[key.strip()] = value.strip().strip('"').strip("'")
    except OSError:
        pass
    return env


def write_log(line):
    try:
        os.makedirs(os.path.dirname(LOG_PATH), exist_ok=True)
        with open(LOG_PATH, "a", encoding="utf-8") as fh:
            fh.write(line + "\n")
        with open(LOG_PATH, encoding="utf-8", errors="replace") as fh:
            rows = fh.read().splitlines()[-200:]
        with open(LOG_PATH + ".tmp", "w", encoding="utf-8") as fh:
            fh.write("\n".join(rows) + "\n")
        os.replace(LOG_PATH + ".tmp", LOG_PATH)
    except OSError:
        pass


def tail_file(path, lines=8, max_chars=1200):
    try:
        with open(path, encoding="utf-8", errors="replace") as fh:
            rows = [row.rstrip() for row in fh if row.strip()]
        return "\n".join(rows[-lines:])[-max_chars:]
    except OSError:
        return "(log tidak tersedia)"


def send_telegram(text):
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    env = load_env(ENV_PATH)
    token = env.get("TELEGRAM_BOT_TOKEN", "").strip()
    chat_id = env.get("OWNER_CHAT_ID", "").strip()
    if not token or not chat_id:
        write_log(f"{now} send skipped: TELEGRAM_BOT_TOKEN/OWNER_CHAT_ID kosong")
        return False
    payload = json.dumps(
        {
            "chat_id": chat_id,
            "text": text[:3900],
            "disable_web_page_preview": True,
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/sendMessage",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            ok = resp.status == 200
            write_log(f"{now} send ok={ok} status={resp.status}")
            return ok
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:200]
        write_log(f"{now} send failed HTTP {exc.code}: {detail}")
        return False
    except Exception as exc:  # noqa: BLE001 - jangan bocorkan URL/token ke log
        write_log(f"{now} send failed {type(exc).__name__}: {str(exc)[:160]}")
        return False


def compose_unit(instance):
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    host = socket.gethostname()
    instance = instance.strip()
    if instance.startswith("restore-drill"):
        title = f"Restore drill Mem0 VPS GAGAL ({now})"
        logfile = DRILL_LOG
    elif instance.startswith("backup"):
        title = f"Backup Mem0 VPS GAGAL ({now})"
        logfile = BACKUP_LOG
    else:
        title = f"Unit Mem0 VPS gagal: {instance} ({now})"
        logfile = BACKUP_LOG
    body = tail_file(logfile)
    return f"[Mem0 VPS] {title}\nHost: {host}\nInstance: {instance}\n\n{body}"


def main():
    args = sys.argv[1:]
    if not args:
        print("usage: mem0-alert.py unit <instance> | send <text> | test", file=sys.stderr)
        return 2
    cmd = args[0]
    if cmd == "unit" and len(args) >= 2:
        return 0 if send_telegram(compose_unit(args[1])) else 1
    if cmd == "send" and len(args) >= 2:
        return 0 if send_telegram(args[1]) else 1
    if cmd == "test":
        now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
        return 0 if send_telegram(f"[Mem0 VPS] Test alert Telegram OK ({now})") else 1
    print("perintah tidak dikenal", file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
