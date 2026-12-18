#!/usr/bin/env python3
"""Ambil backup offsite terbaru dari Supabase Storage, verifikasi SHA256, dekripsi,
lalu restore kedua dump (mem0_app + postgres/pgvector) ke container Postgres sementara.

Dijalankan oleh mem0-restore-drill.timer (mingguan) dan bisa dijalankan manual:
  sudo /data/mem0/venv/bin/python /usr/local/sbin/mem0-restore-drill.py
"""
import datetime
import hashlib
import json
import os
import re
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

OFFSITE_ENV = os.environ.get("MEM0_OFFSITE_ENV", "/data/mem0/offsite.env")
LOG_PATH = os.environ.get("MEM0_DRILL_LOG", "/data/backups/mem0/restore-drill.log")
DOCKER_BIN = os.environ.get("DOCKER_BIN", "/usr/bin/docker")
CONTAINER_NAME = "mem0-restore-drill"
MAX_AGE_HOURS = float(os.environ.get("MEM0_DRILL_MAX_AGE_HOURS", "48"))
REQUIRED_FILES = {
    "mem0_app.dump",
    "postgres.dump",
    "history.db",
    ".env",
    "docker-compose.yml",
    "llm_proxy.py",
    "server.py",
}


def write_log(line):
    print(line, flush=True)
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


def load_env_file(path):
    env = {}
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            env[key.strip()] = value.strip().strip('"').strip("'")
    return env


def run(cmd, timeout=120, check=True, env=None):
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, env=env)
    if check and proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "").strip()[-400:]
        raise RuntimeError(f"{' '.join(cmd[:4])} rc={proc.returncode}: {detail}")
    return proc


def http_request(url, headers, method="GET", data=None, timeout=120):
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read()


def psql_scalar(sql):
    proc = run(
        [
            DOCKER_BIN,
            "exec",
            CONTAINER_NAME,
            "psql",
            "-U",
            "postgres",
            "-d",
            "mem0_app",
            "-tAc",
            sql,
        ],
        timeout=30,
    )
    return proc.stdout.strip()


def drill():
    started = time.time()
    env = load_env_file(OFFSITE_ENV)
    base = env.get("SUPABASE_URL", "").rstrip("/")
    service_key = env.get("SUPABASE_SERVICE_KEY", "")
    passphrase = env.get("MEM0_BACKUP_PASSPHRASE", "")
    bucket = env.get("SUPABASE_BUCKET", "backups")
    prefix = env.get("SUPABASE_PREFIX", "mem0/").strip("/")
    prefix = (prefix + "/") if prefix else ""
    if not base or not service_key or not passphrase:
        raise RuntimeError("offsite.env tidak lengkap (SUPABASE_URL/SUPABASE_SERVICE_KEY/MEM0_BACKUP_PASSPHRASE)")

    auth = {
        "apikey": service_key,
        "Authorization": "Bearer " + service_key,
    }

    list_payload = json.dumps(
        {
            "prefix": prefix,
            "limit": 100,
            "offset": 0,
            "sortBy": {"column": "name", "order": "desc"},
        }
    ).encode("utf-8")
    status, body = http_request(
        f"{base}/storage/v1/object/list/{bucket}",
        {**auth, "Content-Type": "application/json"},
        method="POST",
        data=list_payload,
        timeout=30,
    )
    if status != 200:
        raise RuntimeError(f"list Supabase HTTP {status}: {body[:200]!r}")
    items = json.loads(body.decode("utf-8"))
    pattern = re.compile(r"^mem0-full-(\d{8}-\d{6})\.tar\.gz\.enc$")
    candidates = []
    for item in items:
        match = pattern.match(item.get("name", ""))
        if match:
            stamp = datetime.datetime.strptime(match.group(1), "%Y%m%d-%H%M%S").replace(
                tzinfo=datetime.timezone.utc
            )
            candidates.append((stamp, item["name"]))
    if not candidates:
        raise RuntimeError("tidak ada objek backup offsite yang cocok di Supabase")
    candidates.sort(reverse=True)
    stamp, name = candidates[0]
    age_hours = (datetime.datetime.now(datetime.timezone.utc) - stamp).total_seconds() / 3600.0
    if age_hours > MAX_AGE_HOURS:
        raise RuntimeError(f"backup offsite terbaru terlalu lama: {name} ({age_hours:.1f} jam > {MAX_AGE_HOURS:.0f} jam)")

    def download(obj_name):
        quoted = urllib.parse.quote(prefix + obj_name, safe="/")
        st, data = http_request(
            f"{base}/storage/v1/object/authenticated/{bucket}/{quoted}",
            auth,
            timeout=120,
        )
        if st != 200:
            raise RuntimeError(f"download {obj_name} HTTP {st}: {data[:200]!r}")
        return data

    blob = download(name)
    expected = download(name + ".sha256").decode("utf-8", "replace").strip().split()
    if not expected:
        raise RuntimeError("sidecar .sha256 kosong")
    actual = hashlib.sha256(blob).hexdigest()
    if actual != expected[0]:
        raise RuntimeError(f"sha256 mismatch untuk {name}: {actual} != {expected[0]}")

    with tempfile.TemporaryDirectory(prefix="mem0-restore-drill-") as work:
        enc_path = os.path.join(work, name)
        with open(enc_path, "wb") as fh:
            fh.write(blob)
        tar_path = os.path.join(work, "archive.tar.gz")
        run(
            [
                "openssl",
                "enc",
                "-d",
                "-aes-256-cbc",
                "-pbkdf2",
                "-iter",
                "200000",
                "-md",
                "sha256",
                "-pass",
                "env:MEM0_BACKUP_PASSPHRASE",
                "-in",
                enc_path,
                "-out",
                tar_path,
            ],
            timeout=60,
            check=True,
            env={**os.environ, "MEM0_BACKUP_PASSPHRASE": passphrase},
        )
        ex = os.path.join(work, "extract")
        os.makedirs(ex)
        with tarfile.open(tar_path, "r:gz") as tf:
            members = tf.getmembers()
            for member in members:
                norm = os.path.normpath(member.name)
                if member.name.startswith("/") or ".." in norm.split(os.sep):
                    raise RuntimeError(f"entry arsip tidak aman: {member.name}")
            tf.extractall(ex)
        names = set(os.listdir(ex))
        missing = sorted(REQUIRED_FILES - names)
        if missing:
            raise RuntimeError(f"file wajib tidak ada di arsip: {', '.join(missing)}")
        if "offsite.env" in names or "alert.env" in names:
            raise RuntimeError("arsip berisi file konfigurasi secret yang seharusnya dikecualikan")

        run([DOCKER_BIN, "rm", "-f", CONTAINER_NAME], timeout=30, check=False)
        try:
            run(
                [
                    DOCKER_BIN,
                    "run",
                    "-d",
                    "--name",
                    CONTAINER_NAME,
                    "-e",
                    "POSTGRES_PASSWORD=restore-drill-temp",
                    "pgvector/pgvector:pg17",
                ],
                timeout=90,
            )
            ready = False
            for _ in range(40):
                probe = run(
                    [DOCKER_BIN, "exec", CONTAINER_NAME, "pg_isready", "-U", "postgres"],
                    timeout=15,
                    check=False,
                )
                if probe.returncode == 0:
                    ready = True
                    break
                time.sleep(1)
            if not ready:
                raise RuntimeError("container Postgres sementara tidak kunjung siap")

            run([DOCKER_BIN, "cp", os.path.join(ex, "mem0_app.dump"), f"{CONTAINER_NAME}:/tmp/mem0_app.dump"], timeout=60)
            run([DOCKER_BIN, "cp", os.path.join(ex, "postgres.dump"), f"{CONTAINER_NAME}:/tmp/postgres.dump"], timeout=60)
            run([DOCKER_BIN, "exec", CONTAINER_NAME, "psql", "-U", "postgres", "-c", "CREATE DATABASE mem0_app;"], timeout=30)
            run([DOCKER_BIN, "exec", CONTAINER_NAME, "psql", "-U", "postgres", "-c", "CREATE DATABASE restored_vec;"], timeout=30)
            run(
                [
                    DOCKER_BIN,
                    "exec",
                    CONTAINER_NAME,
                    "pg_restore",
                    "-U",
                    "postgres",
                    "-d",
                    "mem0_app",
                    "--no-owner",
                    "--no-privileges",
                    "/tmp/mem0_app.dump",
                ],
                timeout=120,
            )
            run(
                [
                    DOCKER_BIN,
                    "exec",
                    CONTAINER_NAME,
                    "pg_restore",
                    "-U",
                    "postgres",
                    "-d",
                    "restored_vec",
                    "--no-owner",
                    "--no-privileges",
                    "/tmp/postgres.dump",
                ],
                timeout=120,
            )
            app_row = psql_scalar(
                "select (select count(*) from users)||'|'||(select count(*) from api_keys)||'|'||"
                "(select count(*) from request_logs)||'|'||(select version_num from alembic_version limit 1)||'|'||"
                "(select count(*) from settings where key='config_overrides')"
            )
            vec_row = run(
                [
                    DOCKER_BIN,
                    "exec",
                    CONTAINER_NAME,
                    "psql",
                    "-U",
                    "postgres",
                    "-d",
                    "restored_vec",
                    "-tAc",
                    "select (select count(*) from memories)||'|'||(select count(*) from memories_entities)||'|'||"
                    "(select count(*) from pg_extension where extname='vector')",
                ],
                timeout=30,
            ).stdout.strip()
            app_parts = app_row.split("|")
            vec_parts = vec_row.split("|")
            if len(app_parts) != 5 or len(vec_parts) != 3:
                raise RuntimeError(f"format hasil query tidak terduga: app={app_row!r} vec={vec_row!r}")
            users, api_keys, request_logs = int(app_parts[0]), int(app_parts[1]), int(app_parts[2])
            alembic = app_parts[3]
            cfg_count = int(app_parts[4])
            memories, entities, has_vector = int(vec_parts[0]), int(vec_parts[1]), int(vec_parts[2])
            if users < 1 or api_keys < 1 or cfg_count < 1 or not alembic:
                raise RuntimeError(f"validasi DB app gagal: {app_row}")
            if memories < 1 or has_vector != 1:
                raise RuntimeError(f"validasi DB vektor gagal: {vec_row}")
            elapsed = round(time.time() - started, 2)
            write_log(
                f"{datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')} "
                f"restore-drill ok object={prefix}{name} bytes={len(blob)} sha256={actual} "
                f"users={users} api_keys={api_keys} request_logs={request_logs} alembic={alembic} "
                f"cfg_overrides={cfg_count} memories={memories} entities={entities} vector_ext=1 "
                f"duration_s={elapsed}"
            )
        finally:
            run([DOCKER_BIN, "rm", "-f", CONTAINER_NAME], timeout=30, check=False)


def main():
    try:
        drill()
        return 0
    except Exception as exc:  # noqa: BLE001
        write_log(
            f"{datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')} "
            f"restore-drill failed: {str(exc)[:500]}"
        )
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
