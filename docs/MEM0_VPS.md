# Mem0 VPS Self-Hosted (Official OSS Stack)

Dokumen operasional untuk deployment Mem0 self-hosted di VPS InstaBox `bonsai-ai-server`
(`m_agrark327krfkeeiysvmqvw4i4`). Semua stack memakai upstream resmi `mem0ai/mem0`
tag `v2.2.1` (commit `94c3fe9`), bukan implementasi custom.

## Arsitektur Runtime

| Komponen | Lokasi / Container | Bind | Catatan |
| :--- | :--- | :--- | :--- |
| Official Mem0 API | `mem0-official-mem0-1` (`mem0-official-api:2.2.1`) | `127.0.0.1:8888 -> 8000` | Image dibangun dari `/data/mem0/official/Dockerfile` |
| Postgres + pgvector | `mem0-official-postgres-1` (`pgvector/pgvector:pg17`) | `127.0.0.1:8432 -> 5432` | Database `mem0_app` (auth/API key/settings/log) dan `postgres` (vektor memori) |
| Official Dashboard | `mem0-official-dashboard-1` (`mem0-official-dashboard:2.2.1`) | `0.0.0.0:3000 -> 3000` | Next.js resmi `server/dashboard` |
| Gateway kompatibilitas | `mem0-server.service` (`/data/mem0/server.py`) | `0.0.0.0:8000` | FastAPI + Uvicorn, meneruskan route resmi dan menyediakan route Platform `/v1` `/v2` `/v3` |
| LLM/Embedding Fallback Proxy | `mem0-official-llm_proxy-1` (`mem0-official-api:2.2.1`, script `/data/mem0/llm_proxy.py`) | Internal Docker `llm_proxy:8010` (tidak dipublikasikan) | OpenAI-compatible proxy: rotasi 8 API key + fallback model aktif + fallback key embedding |
| History SQLite | `/data/mem0/official/history/history.db` | - | Dipakai official API untuk history perubahan memori |

Direktori utama di VPS:

- `/data/mem0/official/`: `docker-compose.yml`, `Dockerfile`, `.env`, source dashboard hasil build, `admin-credentials.txt`.
- `/data/mem0/`: `server.py` (deploy gateway), `llm_proxy.py` (deploy proxy fallback), `mem0.env`, `bridge.py` (fallback exec dashboard), `venv/` (runtime Python gateway), `history.db` (legacy).
- `/data/backups/mem0/`: arsip backup harian baru (termasuk `llm_proxy.py`).
- `/data/backups/`: backup pre-migrasi Qdrant, export memori, dan `legacy-qdrant-20261218/` (arsip direktori Qdrant lama yang sudah tidak dipakai gateway resmi).

## URL Publik dan Akun

- Dashboard resmi: `https://3000-agrark327krfkeeiysvmqvw4i4.instabox.tech`
- Gateway API: `https://8000-agrark327krfkeeiysvmqvw4i4.instabox.tech`
- Akun admin dashboard: `raflyyyf02@gmail.com` (password tersimpan di VPS `/data/mem0/official/admin-credentials.txt`, mode `0600`; jangan pernah commit atau mencetak isinya).
- API key gateway/admin: `MEM0_SERVER_API_KEY` di `/data/mem0/mem0.env` dan `ADMIN_API_KEY` di `/data/mem0/official/.env` (nilai sama, jangan dicetak ke log/chat).

Port publik 3000 (`mem0-dashboard`), 8000 (`mem0-server`), dan 8081 (`bonsai-llama`) terdaftar
di InstaBox dengan `access: public` dan `expiresAt: null`, sehingga tetap ada setelah VPS resume.

## Konfigurasi Model (Gemini AI Studio + Proxy Fallback)

Tersimpan permanen di Postgres official (`mem0_app.settings`, key `config_overrides`) dan
bertahan setelah container `mem0` di-recreate/restart:

- LLM: provider `openai` melalui proxy internal (`openai_base_url: http://llm_proxy:8010/v1`), model `gemini-3.5-flash-lite`.
- Embedder: provider `openai` melalui proxy internal (`openai_base_url: http://llm_proxy:8010/v1`), model `gemini-embedding-001`, `embedding_dims: 768`.
- Pool 8 API key Gemini dan daftar model fallback ada di `/data/mem0/mem0.env` (`MEM0_LLM_KEYS`, `MEM0_LLM_MODELS`); API key default official (`GOOGLE_API_KEY`) ada di `/data/mem0/official/.env`. Tidak ada secret di repo.

Halaman `Configuration` pada dashboard menampilkan provider `openai` dengan model Gemini
karena proxy berbicara protokol OpenAI-compatible; detail fallback ada di bagian berikutnya.
Halaman `Categories`, `Webhooks`, `Analytics`, dan `Export` pada dashboard self-hosted memang
ditandai `PRO` dan terkunci oleh upstream (hanya untuk Mem0 Cloud/Enterprise); ini bukan
kesalahan konfigurasi.

Jika seluruh kandidat fallback proxy gagal (misalnya semua key/model limit bersamaan), plugin
agent akan mengosongkan slot batch yang gagal dan mengulang flush otomatis pada sesi
berikutnya (maksimal 5 attempt). Event gateway yang gagal menyimpan detail error di
`GET /v1/event/{event_id}/`.

## Gateway (`scripts/mem0-vps/server.py`)

- Route official diteruskan transparan ke upstream `127.0.0.1:8888` (status/header dipertahankan):
  `/auth/*`, `/api-keys*`, `/requests*`, `/configure*`, `/entities`, `/memories*`, `/memories`.
- Route Platform auth gateway: `/v1/*`, `/v2/*`, `/v3/*` memakai header `Authorization: Token <MEM0_SERVER_API_KEY>`.
- `POST /v3/memories/add/` dan `/v1/memories/` dengan `infer=true` bersifat asinkron:
  gateway langsung mengembalikan `event_id: "sync-..."` berstatus `PENDING` lalu menjalankan
  ekstraksi di thread background. `infer=false` tetap sinkron.
- Konkurensi add ke upstream dibatasi `_ADD_SEMAPHORE` (env `MEM0_UPSTREAM_ADD_CONCURRENCY`, default 4).
- Event async disimpan in-memory (maks 500, evict event non-PENDING). Event ID yang tidak dikenal
  mengembalikan status `SUCCEEDED` sintetis untuk kompatibilitas klien Platform.
- `GET /health` mengembalikan `{"status":"ok","backend":"mem0-oss-official","version":"2.2.1","upstream":true}`.

Deploy ulang gateway:

```bash
sudo cp scripts/mem0-vps/server.py /data/mem0/server.py
sudo systemctl restart mem0-server.service
curl -s http://127.0.0.1:8000/health
```

## Backup, Restore, dan Prune Log

Unit systemd yang terpasang di VPS (file sumber ada di `scripts/mem0-vps/`):

- `mem0-backup.timer` (daily `03:30 UTC`, `RandomizedDelaySec=300`, `Persistent=true`)
  menjalankan `mem0-backup.service` -> `/usr/local/sbin/mem0-backup.sh`.
- `mem0-prune-logs.timer` (daily `03:45 UTC`, `Persistent=true`) menjalankan
  `mem0-prune-logs.service` -> `python scripts/prune_request_logs.py` di container official
  (`REQUEST_LOG_RETENTION_DAYS=30`).

Isi backup `/data/backups/mem0/mem0-full-YYYYMMDD-HHMMSS.tar.gz` (mode `0600`, retensi default 14 hari):

- `mem0_app.dump` dan `postgres.dump` (format custom `pg_dump -Fc`)
- `history.db` (SQLite backup API, aman terhadap WAL)
- `.env`, `docker-compose.yml`, `Dockerfile`, `admin-credentials.txt`, `mem0.env`, `server.py`, `llm_proxy.py`, `mem0-server.service`

Verifikasi restore yang pernah dilakukan: ekstrak arsip, restore kedua dump ke container
`pgvector/pgvector:pg17` sementara, lalu cocokkan jumlah user (`1`), API key (`2`), settings
(`config_overrides`), request log, dan jumlah memori (`66` saat uji; bertambah sesuai aktivitas).
Selalu bersihkan container uji setelah selesai.

Catatan prune: pada 2026-12-18 seluruh 584 `request_logs` masih berumur < 30 hari (dibuat
hari itu saat pengujian), sehingga prune belum menghapus baris. Timer berikutnya akan
menghapus log yang lebih tua dari 30 hari.

## Fallback LLM dan Embedding (Limit / High Demand / Error)

Masalah nyata yang pernah terjadi: Gemini mengembalikan `503 UNAVAILABLE` (high demand)
saat ekstraksi sehingga flush plugin gagal (`semantic-failed`). Untuk mencegah sistem
berhenti merespons, official Mem0 kini diarahkan ke proxy internal OpenAI-compatible
`llm_proxy` (container `mem0-official-llm_proxy-1`, script `/data/mem0/llm_proxy.py`,
listen `llm_proxy:8010` hanya di jaringan Docker `mem0_network`, tidak ada port publik).

Alur: `plugin/API -> gateway :8000 -> official Mem0 :8888 -> llm_proxy:8010 -> Gemini OpenAI-compatible endpoint`.

Konfigurasi `settings.config_overrides` official (bertahan setelah container restart):

- LLM: provider `openai`, `model: gemini-3.5-flash-lite`, `api_key: mem0-local-proxy`, `openai_base_url: http://llm_proxy:8010/v1`
- Embedder: provider `openai`, `model: gemini-embedding-001`, `embedding_dims: 768`, `api_key: mem0-local-proxy`, `openai_base_url: http://llm_proxy:8010/v1`

Label provider `openai` di dashboard adalah karena proxy berbicara protokol OpenAI-compatible;
model aktual tetap Gemini. Jangan mengubah bagian LLM/Embedder lewat halaman `Configuration`
dashboard tanpa mengembalikannya ke `openai_base_url=http://llm_proxy:8010/v1` (atau gunakan
prosedur di bawah).

Sumber key dan model di `/data/mem0/mem0.env`:

- `MEM0_LLM_KEYS`: 8 API key Gemini aktif (rotasi round-robin per request, cooldown per key/model).
- `MEM0_LLM_MODEL=gemini-3.5-flash-lite`
- `MEM0_LLM_MODELS=gemini-3.5-flash-lite,gemini-flash-lite-latest,gemini-3.1-flash-lite,gemini-2.5-flash` (urutan fallback yang diuji aktif 2026-12-18).
- Embedding: `gemini-embedding-001` dimensi 768 lewat endpoint `/v1/embeddings` proxy dengan rotasi 8 key.

Perilaku fallback (`llm_proxy.py`):

| Kondisi upstream | Aksi proxy |
| :--- | :--- |
| `200` | Respons diteruskan ke official Mem0 |
| `404` (model deprecated/tidak tersedia) | Model di-cooldown 600 dtk, lanjut model berikutnya di rantai |
| `503` (high demand) | Model di-cooldown 20 dtk, lanjut model berikutnya |
| `429` (limit/quota key) | Key di-cooldown 45 dtk, coba key lain pada model yang sama; jika semua key limit, lanjut model berikutnya |
| `401`/`403` atau `API key not valid` | Key di-cooldown 300 dtk, coba key lain |
| `5xx` lain / `408` / timeout / error jaringan | Coba key/model berikutnya dengan batas total deadline (`MEM0_LLM_TOTAL_DEADLINE`, default 95 dtk chat, 45 dtk embedding) |
| `400`/`422` (request tidak valid) | Dikembalikan langsung tanpa retry |
| Semua kandidat gagal | HTTP `503` JSON error `all_candidates_failed` (detail percobaan terakhir, key tetap tersamar) |

Model yang diuji dan tidak dipakai di rantai: `gemini-2.5-flash-lite` (404 tidak tersedia untuk
user baru), `gemini-2.0-flash`/`gemini-2.5-pro`/`gemini-4-argon` (404), `gemini-4-neon`/`gemini-4-carbon`
(429 kuota key), `gemini-3.5-flash`/`gemini-3.6-flash`/`gemini-3.7-flash`/`gemini-3.8-flash`/`gemini-4-hydrogen`/`gemini-flash-latest`
(timeout >25 dtk pada uji), `gemma-4-26b-a4b-it` (503 high demand).

Bukti verifikasi 2026-12-18:

- `GET /health` proxy via container official: `{"status":"ok","keys":8,"models":[...4 model aktif...]}`.
- `POST /v1/embeddings` internal: HTTP 200, dimensi `[768]`.
- Request chat dengan model mati `gemini-2.5-flash-lite` -> 404 -> fallback `gemini-3.5-flash-lite` -> HTTP 200.
- Request chat dengan model high-demand `gemma-4-26b-a4b-it` -> 503 -> fallback `gemini-3.5-flash-lite` -> HTTP 200 (3,54 dtk).
- Request chat dengan model kuota habis `gemini-4-carbon` -> 8 key mendapat 429 -> fallback `gemini-3.5-flash-lite` -> HTTP 200 (1,3 dtk).
- Smoke end-to-end via gateway `/v3/memories/add/` (infer=true) -> event `SUCCEEDED`, 1 memori tersimpan, `/v3/memories/search/` menemukan memori tersebut, lalu dibersihkan (sisa 0). Log proxy menunjukkan rotasi key 4,5,6,7,0 saat embedding/chat.
- Setelah `docker restart mem0-official-mem0-1`: `/configure` tetap `openai` + `http://llm_proxy:8010/v1`, `/v1/stats/` total 68, model `gemini-3.5-flash-lite`, embedder `gemini-embedding-001`, dims 768, dashboard publik `/api/health` 200, proxy `healthy` dengan restart policy `unless-stopped`.

File backup sebelum perubahan: `/data/backups/mem0/{docker-compose.yml,mem0.env}.bak-20261218-095325` dan
`/data/backups/mem0/config-overrides.pre-llm-proxy.json` (mode 600, berisi secret).

Rollback konfigurasi official Mem0 ke provider Gemini direct (bila diperlukan):

```bash
# di VPS: salin backup JSON ke container Postgres lalu update settings
sudo docker cp /data/backups/mem0/config-overrides.pre-llm-proxy.json mem0-official-postgres-1:/tmp/config-overrides.json
sudo docker exec -i mem0-official-postgres-1 psql -U postgres -d mem0_app <<'SQL'
\set cfg `cat /tmp/config-overrides.json`
UPDATE settings SET value = :'cfg' WHERE key='config_overrides';
SQL
sudo docker restart mem0-official-mem0-1
```

Setelah rollback, verifikasi ulang `/configure`, `/v1/stats/`, dan dashboard.

## Autostart dan Keepalive

- Container official memakai `restart: unless-stopped`; Docker service enabled.
- `mem0-server.service`, `mem0-backup.timer`, `mem0-prune-logs.timer` berstatus `enabled`.
- Dashboard aplikasi (`src/baileys_backup_web.ts`, `src/api-handlers/cron/reminders.ts`)
  sudah memanggil keepalive dan auto-resume untuk `mem0` (`MEM0_KEEPALIVE_LEASE_ID`,
  `getVpsDepsForKind('mem0')`); toggle ada di kartu Mem0 pada dashboard web.

## Verifikasi Cepat

```bash
systemctl is-active mem0-server.service
sudo docker compose -f /data/mem0/official/docker-compose.yml ps
curl -s https://8000-agrark327krfkeeiysvmqvw4i4.instabox.tech/health
# ganti <TOKEN> dari /data/mem0/mem0.env
curl -s -H "Authorization: Token <TOKEN>" https://8000-agrark327krfkeeiysvmqvw4i4.instabox.tech/v1/stats/
curl -s https://3000-agrark327krfkeeiysvmqvw4i4.instabox.tech/api/health
```

## Integrasi Plugin Agent (Auto-Memory)

Semua plugin memakai gateway VPS (`DEFAULT_API_URL` atau env `MEM0_API_URL`) dan API key dari
env `MEM0_API_KEY` User Windows atau file `api-key` di data dir plugin. Jangan menulis nilai
token ke dokumen, commit, atau log.

| Harness | Status | Lokasi Konfigurasi | Bukti |
| :--- | :--- | :--- | :--- |
| OpenCode | Aktif, terverifikasi end-to-end | `~/.config/opencode/opencode.json`, `~/.config/opencode/vendor/mem0-opencode-plugin` (`@mem0/opencode-plugin` v0.4.1 dipatch ke URL VPS) | 10 tool (`add_memory`, `search_memories`, `get_memories`, dll) + auto-capture dan recall context terbukti; data uji dibersihkan |
| Antigravity | Aktif, terverifikasi | `~/.gemini/config/plugins/mem0` (hooks `PreInvocation`, `PostToolUse`, `Stop`), data dir `~/.gemini/antigravity/plugin_data/mem0` | 50 events terekam; pending handoff `d37acfdc...` berhasil di-recover (`semantic-succeeded`, 2 memori); smoke test baru 2 memori + recall `injectSteps` terisi lalu dibersihkan |
| Codex CLI/Desktop | Aktif, terverifikasi | `~/.codex/plugins/mem0`, `~/.codex/hooks.json`, `~/.codex/config.toml` (`[mcp_servers.mem0]`, `[hooks.state]` trust 8 hook mem0) | `hooks/list` 23/23 `trusted`; MCP `search_memories` mengembalikan memori; smoke test hook flush `semantic-succeeded` (2 memori), recall `additionalContext` terisi, cleanup 0 |
| Claude Code CLI | File disiapkan, CLI belum terpasang | `~/.claude/plugins/marketplaces/mem0-plugins`, cache plugin, `~/.claude/settings.json`, data dir `~/.claude/plugins/data/mem0-mem0-plugins` | Hook/perintah diuji manual; belum ada binary `claude` untuk uji aplikasi penuh |
| Cursor | Tidak terpasang | `~/.cursor` hanya sisa direktori; `~/.mem0/cursor-plugin` | Tidak diuji end-to-end |

Catatan operasional plugin:

- Restart aplikasi harness (Antigravity/Codex/OpenCode) setelah mengubah env User Windows
  `MEM0_API_KEY` / `MEM0_API_URL` agar proses baru mewarisi nilai terbaru.
- Plugin plugin v0.3.3 membatasi flush 5 attempt per packet dan menyimpan handoff di
  `<plugin_data_dir>/pending/`; handoff yang gagal di-retry saat `session-start` berikutnya.
- Codex hooks memakai path absolut Python Windows dan `--plugin-data-dir C:\Users\RaflyF\.mem0\codex-plugin`;
  trust hash dihitung Codex dari definisi hook (`hooks/list` -> `currentHash`) dan disimpan di
  `[hooks.state.'C:\Users\RaflyF\.codex\hooks.json:<event>:<group>:<handler>']`.
- Verifikasi cepat lokal:
  - `codex mcp list` / `codex mcp get mem0`
  - Buka `codex app-server` lalu panggil `hooks/list` untuk memastikan semua hook `trusted`.
- Data uji/smoke plugin selalu dihapus setelah verifikasi (`DELETE /v1/memories/?user_id=...`).
  Memori produksi saat dokumentasi ini ditulis: 68 item (66 hasil migrasi + 2 hasil recovery
  handoff Antigravity).

## File Repo Terkait

- `scripts/mem0-vps/server.py`: gateway FastAPI.
- `scripts/mem0-vps/llm_proxy.py`: proxy internal OpenAI-compatible untuk fallback LLM/embedding (rotasi key + fallback model).
- `scripts/mem0-vps/backup.sh`, `mem0-backup.service`, `mem0-backup.timer`, `mem0-prune-logs.service`, `mem0-prune-logs.timer`: unit backup/prune VPS.
- `scripts/mem0-vps/bridge.py`: fallback exec dashboard (tetap dipertahankan).
- `src/mem0_vps.ts`, `src/api-handlers/mem0.ts`, `src/components/dashboard/Mem0MemoriesPanel.tsx`: klien dan halaman Memori Mem0 di dashboard web.
