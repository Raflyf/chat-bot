#!/usr/bin/env python3
"""Cek kesegaran backup lokal, backup offsite, dan restore drill Mem0 VPS.

Dijalankan harian oleh mem0-backup-watchdog.timer. Bila ada masalah, kirim alert
Telegram via /usr/local/sbin/mem0-alert.py (dedupe 12 jam untuk masalah yang sama).
"""
import datetime
import hashlib
import json
import os
import re
import subprocess
import sys

BACKUP_DIR = os.environ.get("MEM0_BACKUP_DIR", "/data/backups/mem0")
OFFSITE_ENV = "/data/mem0/offsite.env"
OFFSITE_LOG = os.path.join(BACKUP_DIR, "backup.log")
DRILL_LOG = os.path.join(BACKUP_DIR, "restore-drill.log")
STATE_PATH = os.path.join(BACKUP_DIR, "watchdog-state.json")
WATCHDOG_LOG = os.path.join(BACKUP_DIR, "watchdog.log")
ALERT_SCRIPT = os.environ.get("MEM0_ALERT_SCRIPT", "/usr/local/sbin/mem0-alert.py")
BACKUP_MAX_AGE_H = float(os.environ.get("MEM0_WATCHDOG_BACKUP_HOURS", "26"))
DRILL_MAX_AGE_H = float(os.environ.get("MEM0_WATCHDOG_DRILL_HOURS", "216"))
DEDUPE_H = 12.0


def now_utc():
    return datetime.datetime.now(datetime.timezone.utc)


def write_log(line):
    print(line, flush=True)
    try:
        os.makedirs(BACKUP_DIR, exist_ok=True)
        with open(WATCHDOG_LOG, "a", encoding="utf-8") as fh:
            fh.write(line + "\n")
        with open(WATCHDOG_LOG, encoding="utf-8", errors="replace") as fh:
            rows = fh.read().splitlines()[-200:]
        with open(WATCHDOG_LOG + ".tmp", "w", encoding="utf-8") as fh:
            fh.write("\n".join(rows) + "\n")
        os.replace(WATCHDOG_LOG + ".tmp", WATCHDOG_LOG)
    except OSError:
        pass


def parse_log_line(path):
    try:
        with open(path, encoding="utf-8", errors="replace") as fh:
            rows = [row.strip() for row in fh if row.strip()]
        if not rows:
            return None, ""
        last = rows[-1]
        stamp_str = last.split()[0]
        stamp = datetime.datetime.strptime(stamp_str, "%Y-%m-%dT%H:%M:%SZ").replace(
            tzinfo=datetime.timezone.utc
        )
        return stamp, last
    except Exception:
        return None, ""


def hours_since(stamp):
    if stamp is None:
        return None
    return round((now_utc() - stamp).total_seconds() / 3600.0, 2)


def timer_active(unit):
    try:
        proc = subprocess.run(
            ["systemctl", "is-active", unit],
            capture_output=True,
            text=True,
            timeout=15,
        )
        return proc.returncode == 0 and proc.stdout.strip() == "active"
    except Exception:
        return False


def main():
    now = now_utc()
    issues = []
    details = []

    archives = []
    try:
        for name in os.listdir(BACKUP_DIR):
            if re.match(r"^mem0-full-\d{8}-\d{6}\.tar\.gz$", name):
                path = os.path.join(BACKUP_DIR, name)
                archives.append((os.path.getmtime(path), name))
    except OSError:
        pass
    if archives:
        archives.sort(reverse=True)
        backup_age = round((now.timestamp() - archives[0][0]) / 3600.0, 2)
        details.append(f"backup={archives[0][1]} age_h={backup_age}")
        if backup_age > BACKUP_MAX_AGE_H:
            issues.append(f"backup lokal terakhir {backup_age:.1f} jam lalu (> {BACKUP_MAX_AGE_H:.0f} jam): {archives[0][1]}")
    else:
        issues.append("tidak ada arsip backup lokal mem0-full-*.tar.gz")

    offsite_enabled = os.path.exists(OFFSITE_ENV)
    offsite_stamp, offsite_line = parse_log_line(OFFSITE_LOG)
    if not offsite_enabled:
        issues.append("backup offsite belum terkonfigurasi (/data/mem0/offsite.env tidak ada)")
    elif not offsite_line:
        issues.append("log backup kosong/tidak ada")
    else:
        match = re.search(r"offsite=([a-z]+)", offsite_line)
        offsite_state = match.group(1) if match else "unknown"
        age_h = hours_since(offsite_stamp)
        details.append(f"offsite_log={offsite_state} age_h={age_h}")
        if offsite_state != "ok":
            issues.append(f"backup offsite terakhir tidak sukses (offsite={offsite_state})")
        elif age_h is not None and age_h > BACKUP_MAX_AGE_H:
            issues.append(f"backup offsite sukses terakhir {age_h:.1f} jam lalu (> {BACKUP_MAX_AGE_H:.0f} jam)")

    drill_stamp, drill_line = parse_log_line(DRILL_LOG)
    if drill_stamp is not None and " restore-drill ok " in f" {drill_line} ":
        drill_age = hours_since(drill_stamp)
        details.append(f"restore_drill ok age_h={drill_age}")
        if drill_age is not None and drill_age > DRILL_MAX_AGE_H:
            issues.append(f"restore drill sukses terakhir {drill_age:.1f} jam lalu (> {DRILL_MAX_AGE_H:.0f} jam)")
    else:
        issues.append("belum ada restore drill sukses tercatat di restore-drill.log")

    for unit in ("mem0-backup.timer", "mem0-restore-drill.timer"):
        if not timer_active(unit):
            issues.append(f"systemd timer tidak aktif: {unit}")

    if not issues:
        if os.path.exists(STATE_PATH):
            try:
                os.remove(STATE_PATH)
            except OSError:
                pass
        write_log(f"{now.strftime('%Y-%m-%dT%H:%M:%SZ')} watchdog ok {' '.join(details)}")
        return 0

    issues_hash = hashlib.sha256("\n".join(sorted(issues)).encode("utf-8")).hexdigest()[:16]
    last_alert = 0.0
    try:
        state = json.load(open(STATE_PATH, encoding="utf-8"))
        if state.get("issues_hash") == issues_hash:
            last_alert = float(state.get("last_alert_epoch", 0))
    except Exception:
        pass
    if last_alert and (now.timestamp() - last_alert) < DEDUPE_H * 3600:
        write_log(
            f"{now.strftime('%Y-%m-%dT%H:%M:%SZ')} watchdog issues unchanged; alert suppressed "
            f"({len(issues)} masalah)"
        )
        return 0

    message = (
        f"[Mem0 VPS] Peringatan backup/restore ({now.strftime('%Y-%m-%d %H:%M:%S UTC')})\n"
        f"Host: {os.uname().nodename}\n\n- " + "\n- ".join(issues)
        + "\n\nCek: systemctl status mem0-backup.service mem0-restore-drill.service; "
        "tail -n 20 /data/backups/mem0/backup.log /data/backups/mem0/restore-drill.log"
    )
    proc = subprocess.run(
        [sys.executable, ALERT_SCRIPT, "send", message],
        capture_output=True,
        text=True,
        timeout=30,
    )
    if proc.returncode == 0:
        try:
            with open(STATE_PATH, "w", encoding="utf-8") as fh:
                json.dump(
                    {"issues_hash": issues_hash, "last_alert_epoch": now.timestamp(), "issues": issues},
                    fh,
                )
        except OSError:
            pass
        write_log(
            f"{now.strftime('%Y-%m-%dT%H:%M:%SZ')} watchdog alert sent ({len(issues)} masalah) "
            f"hash={issues_hash}"
        )
        return 0
    write_log(f"{now.strftime('%Y-%m-%dT%H:%M:%SZ')} watchdog alert gagal dikirim ({len(issues)} masalah)")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
