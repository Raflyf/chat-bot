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
| LLM/Embedding Fallback Proxy | `mem0-official-llm_proxy-1` (`mem0-official-api:2.2.1`, script `/data/mem0/llm_proxy.py`) | Internal Docker `llm_proxy:8010` (tidak dipublikasikan) | OpenAI-compatible proxy: rotasi 8 API key Gemini + fallback 4 model chat; meneruskan `/v1/embeddings` ke `embed_local` dengan MRL `768d` + L2-normalize |
| Local CPU Embedder | `mem0-official-embed_local-1` (`mem0-official-api:2.2.1`, binary `/data/mem0/embed/bin/llama-server` b13563 + `/data/mem0/embed/models/Qwen3-Embedding-0.6B-Q8_0.gguf`) | Internal Docker `embed_local:8011` (tidak dipublikasikan) | Embedder lokal CPU AVX-512 (`--embeddings --pooling last --embd-normalize 2 -c 4096`), 0 kuota API Gemini (~`764 MiB` RAM) |
| History SQLite | `/data/mem0/official/history/history.db` | - | Dipakai official API untuk history perubahan memori |

Direktori utama di VPS:

- `/data/mem0/official/`: `docker-compose.yml`, `Dockerfile`, `.env`, source dashboard hasil build, `admin-credentials.txt`.
- `/data/mem0/`: `server.py` (deploy gateway), `llm_proxy.py` (deploy proxy fallback), `mem0.env`, `offsite.env` (konfigurasi backup offsite, mode `0600` `root:root`), `bridge.py` (fallback exec dashboard), `venv/` (runtime Python gateway), `history.db` (legacy).
- `/data/backups/mem0/`: arsip backup harian baru (termasuk `llm_proxy.py`); salinan terenkripsi diunggah ke Supabase Storage bucket privat `backups` prefix `mem0/`.
- `/data/backups/`: backup pre-migrasi Qdrant, export memori, dan `legacy-qdrant-20261218/` (arsip direktori Qdrant lama yang sudah tidak dipakai gateway resmi).

## URL Publik dan Akun

- Dashboard resmi: `https://3000-agrark327krfkeeiysvmqvw4i4.instabox.tech` (akses port **private**; tanpa token HTTP 401).
  Link ber-token (`?_token=...`, sekali buka untuk set cookie `__Host-instabox_port_auth`) tersimpan di
  `/data/mem0/official/admin-credentials.txt` baris `dashboard_private_url=`, di `.env` proyek
  `D:\opensource\mem0-public\.env` (`MEM0_DASHBOARD_PRIVATE_URL`), dan shortcut `Mem0 Dashboard.url` di Desktop laptop. Jangan cetak/commit link tersebut.
- Gateway API: `https://8000-agrark327krfkeeiysvmqvw4i4.instabox.tech` (tetap `public` untuk plugin/agent, wajib token `Authorization: Token ...`).
- Akun admin dashboard: `raflyyyf02@gmail.com` (password tersimpan di VPS `/data/mem0/official/admin-credentials.txt`, mode `0600`; jangan pernah commit atau mencetak isinya).
- API key gateway/admin: `MEM0_SERVER_API_KEY` di `/data/mem0/mem0.env` dan `ADMIN_API_KEY` di `/data/mem0/official/.env` (nilai sama, jangan dicetak ke log/chat).

Status port InstaBox (2026-12-18): port `3000` (`mem0-dashboard`) `access: private`; port `8000`
(`mem0-server`) dan `8081` (`bonsai-llama`) `access: public`; `expiresAt: null` semua. Verifikasi:
URL publik 3000 tanpa token -> `401` ("This URL is private..."), buka `tokenUrl` -> `303` +
`Set-Cookie __Host-instabox_port_auth`, lalu `/api/health` dan `/login` dengan cookie -> `200`;
tanpa cookie `/login` -> `401`. Rotasi token bila perlu (link lama mati):

```bash
curl -s -X POST "$INSTABOX_API_BASE/v1/machines/$MEM0_INSTABOX_MACHINE_ID/ports" \
  -H "X-API-Key: $MEM0_INSTABOX_API_KEY" -H "Content-Type: application/json" \
  -d '{"port":3000,"access":"private","rotateToken":true}'
# simpan field tokenUrl dari respons ke admin-credentials.txt, D:\opensource\mem0-public\.env, dan shortcut Desktop
```

## Konfigurasi Model (Gemini AI Studio + Proxy Fallback)

Tersimpan permanen di Postgres official (`mem0_app.settings`, key `config_overrides`) dan
bertahan setelah container `mem0` di-recreate/restart:

- LLM: provider `openai` melalui proxy internal (`openai_base_url: http://llm_proxy:8010/v1`), model `gemini-3.5-flash-lite` (rotasi 8 API key Gemini + fallback 4 model).
- Embedder (Hybrid Lokal sejak 2026-12-21): provider `openai` melalui proxy internal (`openai_base_url: http://llm_proxy:8010/v1`), model **`Qwen3-Embedding-0.6B`**, `embedding_dims: 768` — `llm_proxy` memanggil `http://embed_local:8011/v1/embeddings` (`llama-server` b13563 AVX-512 `--embeddings --pooling last -c 4096`), memotong MRL `1024d -> 768d`, lalu L2-normalize ulang (sub-batch maks 4 item / <= `MEM0_LOCAL_EMBED_MAX_CHARS`, input panjang dipotong head+tail 65/35, antrean prioritas single-worker: input <= `MEM0_LOCAL_EMBED_LONG_THRESHOLD` didahulukan). **0 kuota API key Gemini untuk seluruh `search` & embedding; tidak pernah dicampur vektor dengan `gemini-embedding-001`.**
- Pool 8 API key Gemini dan daftar model fallback ada di `/data/mem0/mem0.env` (`MEM0_LLM_KEYS`, `MEM0_LLM_MODELS`, `MEM0_LOCAL_EMBED_URL=http://embed_local:8011`, `MEM0_LOCAL_EMBED_MODEL=Qwen3-Embedding-0.6B`, `MEM0_LOCAL_EMBED_DIMS=768`, `MEM0_LOCAL_EMBED_MAX_CHARS=2000`, `MEM0_LOCAL_EMBED_LONG_THRESHOLD=480`); API key default official (`GOOGLE_API_KEY`) ada di `/data/mem0/official/.env`. Tidak ada secret di repo.

Halaman `Configuration` pada dashboard menampilkan provider `openai` karena proxy berbicara
protokol OpenAI-compatible; LLM memakai Gemini `gemini-3.5-flash-lite` dan embedder memakai
model lokal `Qwen3-Embedding-0.6B`; detail fallback ada di bagian berikutnya.
Halaman `Categories`, `Webhooks`, `Analytics`, dan `Export` pada dashboard self-hosted sudah
di-unlock dari gate `PRO` upstream (commit VPS `0230c9a` di `/data/mem0/official/repo`) dan
berjalan penuh di atas backend self-hosted resmi (gateway meneruskan route baru lewat
`official_passthrough`):

- `Categories`: `GET/POST /categories`, `DELETE /categories/{name}` — gabungan kategori dari
  metadata memori (`category`, `categories`) dan definisi custom di
  `mem0_app.settings['custom_categories']`; badge `PRO` di sidebar dihapus, label grup jadi
  `FEATURES`.
- `Webhooks`: `GET/POST/PATCH/DELETE /webhooks`, `POST /webhooks/{id}/test` — tabel
  `webhooks` (alembic revisi `007`, idempoten), delivery async worker thread dengan
  `X-Mem0-Signature: sha256=<hmac>` dari secret `whsec_...` (ditampilkan sekali saat create);
  event `memory.created`, `memory.updated`, `memory.deleted`, `search.performed` dipancarkan
  dari handler `server/main.py`.
- `Analytics`: `GET /analytics/overview?window=1h|24h|7d|30d|all` — agregasi `request_logs`
  (total ops, success rate, avg/p95 latency, timeseries, top paths, status breakdown) plus
  ringkasan jumlah memori/user.
- `Export`: `GET /export/memories?format=json|csv|pydantic` — unduh memori (maks 1000) dari
  vector store; halaman dashboard memakai axios blob + preview sample.
- Verifikasi deploy 2026-12-18: image `mem0-official-api:2.2.1` dan
  `mem0-official-dashboard:2.2.1` di-build ulang, alembic `007`, upstream `:8888` + gateway
  `:8000` + URL publik semua 200, CORS preflight `POST /categories` 200 untuk origin
  dashboard, 22/22 test endpoint lulus termasuk pengiriman webhook `search.performed`
  bertanda tangan.
- Audit live terautentikasi 2026-12-18 (pasca-fix `/search`, data produksi tetap 86 memori):
  49/49 cek lulus. Mencakup login admin + `/auth/me`, list/get/history memori, create/update/delete
  memori sementara + cleanup, Categories CRUD + cleanup, Webhooks create/patch/test/delete +
  delivery nyata `memory.created` dengan HMAC-SHA256 valid, Analytics 5 window
  (`1h|24h|7d|30d|all`), Export `json|csv|pydantic` (format invalid `422`), `/requests`,
  `/entities`, `/api-keys`, `/configure`, 12 halaman dashboard `200`, dan CORS preflight
  `/categories`, `/webhooks`, `/analytics/overview`. Fixture sementara (memori, kategori, webhook)
  sudah dihapus dan total memori terverifikasi kembali `86`.

Jika seluruh kandidat fallback proxy gagal (misalnya semua key/model limit bersamaan), plugin
agent akan mengosongkan slot batch yang gagal dan mengulang flush otomatis pada sesi
berikutnya (maksimal 5 attempt). Event gateway yang gagal menyimpan detail error di
`GET /v1/event/{event_id}/`.

## Gateway (`scripts/mem0-vps/server.py`)

- Route official diteruskan transparan ke upstream `127.0.0.1:8888` (status/header dipertahankan):
  `/auth/*`, `/api-keys*`, `/requests*`, `/configure*`, `/entities`, `/memories*`, `/memories`,
  `/categories*`, `/webhooks*`, `/analytics/*`, `/export/*`.
- Route Platform auth gateway: `/v1/*`, `/v2/*`, `/v3/*` memakai header `Authorization: Token <MEM0_SERVER_API_KEY>`.
- `POST /search` melayani dua audiens: token gateway (`Token`/`Bearer`/`X-API-Key` yang cocok
  `MEM0_SERVER_API_KEY`) diproses `_platform_search` (scope ternormalisasi), sedangkan token lain
  (JWT admin dashboard official) diteruskan ke upstream resmi lewat `official_passthrough` sehingga
  REST `/search` official tetap berfungsi di URL gateway publik. Token kosong/invalid ditolak `401`
  oleh upstream. Route `/v1|v2|v3/memories/search/` tetap khusus API token gateway.
- `POST /v3/memories/add/` dan `/v1/memories/` dengan `infer=true` bersifat asinkron:
  gateway langsung mengembalikan `event_id: "sync-..."` berstatus `PENDING` lalu menjalankan
  ekstraksi di thread background. `infer=false` tetap sinkron.
- Konkurensi add ke upstream dibatasi `_ADD_SEMAPHORE` (env `MEM0_UPSTREAM_ADD_CONCURRENCY`, default 4).
- Event async disimpan in-memory (maks 500, evict event non-PENDING). Event ID yang tidak dikenal
  mengembalikan status `SUCCEEDED` sintetis untuk kompatibilitas klien Platform.
- `GET /health` mengembalikan `{"status":"ok","backend":"mem0-oss-official","version":"2.2.1","upstream":true}`.
- `GET /configure` upstream di-cache di gateway dengan TTL `MEM0_CONFIG_CACHE_TTL` (default `900` detik);
  `POST /configure` sukses menginvalidasi cache. `/v1/ping/`, `/v1/stats/`, dan pre-add `infer=true`
  membaca ringkasan cache, jadi `GET /configure` tidak lagi dipanggil setiap request. Route `/configure`
  upstream hanya mengembalikan `get_current_config()` (tanpa panggilan LLM/embedding), sehingga bukan
  pemakan kuota; sebelumnya noise ini muncul karena gateway memanggilnya di setiap ping/stats/add.
  Verifikasi 2026-12-19: setelah restart, panggilan pertama menambah 1 baris `GET /configure` di log
  kontainer resmi, lalu burst 5 panggilan campuran `/v1/ping/` + `/v1/stats/` menambah 0 baris.
- `GET /v1/requests/` mem-proxy request ber-auth admin key gateway ke upstream resmi `/requests`
  (backup sebelum perubahan: `/data/mem0/server.py.bak-20261219-requests-route`) dan membungkus
  hasilnya dalam bentuk paginasi `{results, ...}` agar bisa dibaca dashboard/Monitor. Verifikasi
  live 2026-12-19: HTTP `200`, 5 hasil pada limit awal, `/v1/stats/` total tetap 93.
- Timestamp di halaman dashboard `Memories`, `Entities`, dan `Requests` memakai waktu lokal dengan
  jam: `MMM d, yyyy HH:mm` (plus tooltip `PPpp` di Entities) dan `HH:mm:ss` untuk log request.

Deploy ulang gateway:

```bash
sudo cp scripts/mem0-vps/server.py /data/mem0/server.py
sudo systemctl restart mem0-server.service
curl -s http://127.0.0.1:8000/health
```

## Dashboard Resmi (UI/UX, 2026-12-19)

Source dashboard resmi berada di `/data/mem0/official/repo/server/dashboard` dan dijalankan sebagai
image `mem0-official-dashboard:2.2.1` (`mem0-official-dashboard-1`, port `0.0.0.0:3000`). Halaman
`/dashboard/memories`, `/dashboard/requests`, dan `/dashboard/entities` dirombak di source tersebut
lalu image di-build ulang dan container di-recreate.

Fitur dashboard:

- `Memories`: pencarian teks/ID/metadata, filter `User`, `Agent`, `App / project`, `Source`,
  `Category`, `Run / job label`, rentang tanggal `Created from`/`Created to`, 8 mode sort
  (termasuk header kolom yang bisa diklik), `Rows per page` 20/50/100, kartu statistik
  (total, match, top user, top agent), chip filter aktif + `Reset all` (mengembalikan filter dan
  sort), pagination, detail sheet dengan tombol copy & metadata JSON, modal hapus.
- `Requests`: pencarian path/method/status, filter method, kelas status (`2xx/3xx`, `4xx`, `5xx`),
  tipe auth, rentang tanggal, 6 mode sort (newest/oldest/latency/status), `Rows per page`,
  kartu `Total Requests`/`Success Rate`/`Avg Latency`, chip filter aktif + `Reset all`.
- `Entities`: pencarian entity, filter tipe (`user`/`agent`/`run`), 7 mode sort, kartu statistik
  per tipe, `Reset all`.
- Aksesibilitas: semua `select`/`input`/kontrol utama memiliki `aria-label`; navigasi mobile punya
  `aria-current` untuk halaman aktif.
- Responsif: pada viewport `< lg` sidebar desktop diganti header mobile fixed (brand, link
  `Requests`/`Memories`/`Entities`, menu akun), konten penuh tanpa overflow horizontal; tabel
  menggulir horizontal di dalam `overflow-x-auto`. Viewport Radix `ScrollArea` di-override menjadi
  block pada mobile agar lebar konten tidak melebar mengikuti `min-w` tabel.

Rebuild/deploy dashboard:

```bash
cd /data/mem0/official
docker compose build dashboard
docker compose up -d --no-deps dashboard
# cek lokal di VPS
curl -sI http://127.0.0.1:3000/login | head -1
```

Verifikasi live 2026-12-19 (auth admin + header port privat): login `200`, ketiga halaman `200`;
filter agent `opencode` -> 7 baris; sort `created_at:asc` -> chip `Sort: Oldest created first`;
pagination `Next` berpindah halaman; `Reset all` mengembalikan filter & sort; filter method `POST`
+ sort `Slowest latency first` di Requests berfungsi; pencarian `opencode` di Entities -> 1 baris
`Agent opencode (7)`; `Reset all` mengembalikan default; desktop `1440x900` dan mobile `390x844`
tanpa overflow horizontal; 0 console error, 0 page error, 0 request 4xx/5xx saat verifikasi.
Data produksi tetap 93 memori (78 `rafly` + 15 `mem0-cloud-demo`).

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

### Offsite Backup ke Supabase Storage

Selain arsip lokal, `mem0-backup.sh` mengunggah salinan terenkripsi ke Supabase Storage
(project `fxpgmpospgmdhkssltus.supabase.co`, bucket privat `backups`, prefix `mem0/`) bila
`/data/mem0/offsite.env` ada. File konfigurasi VPS tersebut berisi `SUPABASE_URL`,
`SUPABASE_SERVICE_KEY`, `SUPABASE_BUCKET=backups`, `SUPABASE_PREFIX=mem0/`,
`MEM0_BACKUP_PASSPHRASE`, `MEM0_OFFSITE_RETENTION_DAYS=30` (mode `0600`, `root:root`; contoh di
`scripts/mem0-vps/offsite.env.example`). Nilai secret yang sama (`SUPABASE_URL`,
`SUPABASE_SERVICE_KEY`, `MEM0_BACKUP_PASSPHRASE`) disimpan di `.env` proyek
`D:\opensource\mem0-public\.env` (gitignored; `MEM0_BACKUP_PASSPHRASE` dipindah dari `.env`
chat-bot pada 2026-12-23) untuk restore. `offsite.env` sengaja tidak dimasukkan ke arsip backup.

Alur tiap `mem0-backup.service`:

1. Backup lokal `/data/backups/mem0/mem0-full-YYYYMMDD-HHMMSS.tar.gz` (mode `0600`).
2. Enkripsi dengan `openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -salt` memakai
   `MEM0_BACKUP_PASSPHRASE` -> `mem0-full-...tar.gz.enc` (file sementara dihapus otomatis).
3. Upload ke `POST {SUPABASE_URL}/storage/v1/object/backups/mem0/<name>.enc` plus sidecar
   `<name>.enc.sha256` memakai header `apikey` + `Authorization: Bearer <SUPABASE_SERVICE_KEY>`.
4. Verifikasi listing Supabase (objek ada dan ukuran sama) lalu prune objek `mem0/mem0-full-*`
   yang lebih tua dari `MEM0_OFFSITE_RETENTION_DAYS` (default 30 hari, batch 50).
5. `backup.log` mencatat `sha256=<arsip lokal> offsite=ok ...` atau `offsite=failed <ringkasan error>`.

Jika upload offsite gagal, arsip lokal tetap dibuat dan dicatat; `mem0-backup.service` keluar
dengan status gagal (exit 1) dan pesan error di stderr/journal agar terlihat di monitoring.
`offsite.env` tidak ikut terunggah ke Supabase maupun ke arsip (passphrase harus disimpan
terpisah di laptop/password manager).

Restore dari Supabase (di laptop atau VPS; butuh `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, dan
`MEM0_BACKUP_PASSPHRASE`):

```bash
# 1) Unduh objek + sidecar (ganti <TS>); cek sha256 terhadap isi .sha256 dari listing Supabase
curl -fsS -H "apikey: $SUPABASE_SERVICE_KEY" -H "Authorization: Bearer $SUPABASE_SERVICE_KEY" \
  "$SUPABASE_URL/storage/v1/object/authenticated/backups/mem0/mem0-full-<TS>.tar.gz.enc" \
  -o mem0-full-<TS>.tar.gz.enc
sha256sum mem0-full-<TS>.tar.gz.enc

# 2) Dekripsi lalu ekstrak
export MEM0_BACKUP_PASSPHRASE='...'
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 \
  -pass env:MEM0_BACKUP_PASSPHRASE \
  -in mem0-full-<TS>.tar.gz.enc -out mem0-full-<TS>.tar.gz
mkdir restore && tar -xzf mem0-full-<TS>.tar.gz -C restore

# 3) Restore ke container Postgres sementara (pgvector/pgvector:pg17; di VPS prefix sudo)
docker run -d --name mem0-restore-test -e POSTGRES_PASSWORD=restoretest pgvector/pgvector:pg17
docker cp restore/mem0_app.dump mem0-restore-test:/tmp/mem0_app.dump
docker cp restore/postgres.dump mem0-restore-test:/tmp/postgres.dump
docker exec mem0-restore-test psql -U postgres -c 'CREATE DATABASE mem0_app;'
docker exec mem0-restore-test psql -U postgres -c 'CREATE DATABASE restored_vec;'
docker exec mem0-restore-test pg_restore -U postgres -d mem0_app --no-owner --no-privileges /tmp/mem0_app.dump
docker exec mem0-restore-test pg_restore -U postgres -d restored_vec --no-owner --no-privileges /tmp/postgres.dump
# verifikasi users/api_keys/request_logs/settings di mem0_app dan memories/memories_entities/vector di restored_vec
# lalu hapus container uji: docker rm -f mem0-restore-test
```

Catatan: database vektor produksi official memakai database `postgres` (tabel `memories` dan
`memories_entities`), sedangkan database `mem0_app` menyimpan auth/users/api_keys/settings/request_logs.
Untuk restore ke stack produksi, restore `mem0_app.dump` ke `mem0_app` dan `postgres.dump` ke
database `postgres` (atau arahkan vector store ke database hasil restore).

Bukti verifikasi offsite 2026-12-18:

- `mem0-backup.service` manual run sukses: `/data/backups/mem0/mem0-full-20261218-100741.tar.gz`
  (543056 bytes, sha256 `42641616fbe433ccd55f86441c46940512f9d7d1e99a42af9640a5957291b7f8`),
  offsite `mem0/mem0-full-20261218-100741.tar.gz.enc` (543088 bytes, sha256
  `762328cc3714ce341926ac9af3db6751c4f6da3fade0fe7f4f9f282641cfd3ea`) + sidecar `.sha256`;
  listing Supabase dari VPS dan laptop HTTP 200, ukuran cocok.
- Download dari Supabase di laptop HTTP 200, SHA256 cocok dengan sidecar; dekripsi dengan OpenSSL
  3.5.6 + passphrase dari `D:\opensource\mem0-public\.env` berhasil; SHA256 arsip hasil dekripsi sama dengan arsip
  lokal `426416...`; isi 11 file (kedua dump, `history.db` 208896 bytes, config, tanpa `offsite.env`).
- Restore penuh dari objek Supabase yang diunduh di VPS ke container sementara
  `pgvector/pgvector:pg17`: SHA cocok, dekripsi rc 0, `pg_restore` kedua dump rc 0; `memories`
  82, `memories_entities` 23, ekstensi `vector` 1 = sama dengan produksi; `users` 1, `api_keys` 2,
  `alembic_version` `006`, `config_overrides` berisi `llm_proxy:8010/v1` (2 kemunculan) = sama
  dengan produksi; `request_logs` 991 vs produksi 1034 (selisih request setelah backup 10:07:41 UTC).
  Container uji dan direktori sementara sudah dibersihkan.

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
- Embedder: provider `openai`, `model: Qwen3-Embedding-0.6B`, `embedding_dims: 768`, `api_key: mem0-local-proxy`, `openai_base_url: http://llm_proxy:8010/v1`

Label provider `openai` di dashboard adalah karena proxy berbicara protokol OpenAI-compatible;
model aktual adalah Gemini `gemini-3.5-flash-lite` untuk LLM (chat) dan `Qwen3-Embedding-0.6B`
untuk embedder lokal (bukan Gemini). Label `embedder.config.model` di `settings.config_overrides`
dikoreksi dari `gemini-embedding-001` ke `Qwen3-Embedding-0.6B` pada 2026-12-23 via
`POST http://127.0.0.1:8888/configure` (`X-API-Key` admin; backup `mem0_app`:
`/data/backups/mem0/mem0_app.pre-config-20261223-095103.dump`); `/v1/stats/` kini melaporkan
`embedder: Qwen3-Embedding-0.6B`. Jangan mengubah bagian LLM/Embedder lewat halaman `Configuration`
dashboard tanpa mengembalikannya ke `openai_base_url=http://llm_proxy:8010/v1` (atau gunakan
prosedur di bawah).

Sumber key dan model di `/data/mem0/mem0.env`:

- `MEM0_LLM_KEYS`: 8 API key Gemini aktif (rotasi round-robin per request, cooldown per key/model).
- `MEM0_LLM_MODEL=gemini-3.5-flash-lite`
- `MEM0_LLM_MODELS=gemini-3.5-flash-lite,gemini-flash-lite-latest,gemini-3.1-flash-lite,gemini-2.5-flash` (urutan fallback yang diuji aktif 2026-12-18).
- Embedding (diperbarui 2026-12-21): `MEM0_LOCAL_EMBED_URL=http://embed_local:8011` -> `Qwen3-Embedding-0.6B-Q8_0.gguf` (`llama-server` b13563 AVX-512 `--pooling last`), MRL `1024d -> 768d` + L2-normalize di `llm_proxy.py` (0 kuota API Gemini). Backup pre-migrasi: `/data/backups/mem0/mem0-full-20261221-082427.tar.gz`; seluruh `489` baris `public.memories` sudah di-re-embed seragam (`81,22s`, `REINDEX INDEX memories_hnsw_idx`). Sejak 2026-12-23 input panjang dipotong head+tail maks `2000` char dan embedding masuk antrean prioritas single-worker (lihat bagian Klasifikasi Kind, Latensi Embedding, dan Pemisahan `.env`). Jika suatu saat ingin rollback ke `gemini-embedding-001`, hapus `MEM0_LOCAL_EMBED_URL` dari `/data/mem0/mem0.env` lalu restore `postgres.dump` dari backup pre-migrasi.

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
- Setelah `docker restart mem0-official-mem0-1`: `/configure` tetap `openai` + `http://llm_proxy:8010/v1`, `/v1/stats/` total 68, model `gemini-3.5-flash-lite`, embedder `gemini-embedding-001` (label historis saat itu; dikoreksi ke `Qwen3-Embedding-0.6B` pada 2026-12-23), dims 768, dashboard publik `/api/health` 200, proxy `healthy` dengan restart policy `unless-stopped`.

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

## Klasifikasi Kind, Latensi Embedding, dan Pemisahan `.env` (2026-12-23)

### Klasifikasi `metadata.kind`

Monitor desktop membaca kind dari `metadata.kind` lalu `metadata.type` dengan fallback `record`
(`desktop/src/widgets.rs`). Pada 2026-12-23 seluruh 908 baris `postgres.public.memories` dicek:
800 baris belum memiliki `kind` sehingga tampil generik (terutama Antigravity dan OpenCode).
Perbaikan di gateway `server.py`:

- `_KIND_RULES`: urutan deterministik sama dengan adapter OpenCode `classifyCaptureKind`:
  `error_resolution` -> `decision` -> `implementation` -> `verification` -> default
  `project_learning`; `capture_mode=self_learning` -> `error_resolution`, `session_digest` ->
  `session_summary`.
- `_ensure_metadata_kind` dipanggil pada `POST /v3/memories/add/` (dan alias `/v1/memories/`)
  bila plugin tidak mengirim `metadata.kind`; `_message_body_kind` melengkapi payload resmi
  `POST /memories` yang melewati `official_passthrough` tanpa menimpa `kind` eksplisit.
- Backfill seluruh DB (backup `/data/backups/mem0/postgres-pre-kind-20261223-091441.dump`):
  missing `kind` 800 -> 0, checksum data sebelum/sesudah sama
  (`17b1716534d9d55d7bc13791dfd59138`). Distribusi final 908 baris: `project_learning` 403,
  `error_resolution` 358, `implementation` 77, `verification` 33, `session_summary` 22,
  `decision` 15; per agent: antigravity 657, opencode 128, sync 73, cloud-import 49,
  vps-import 1. Query verifikasi memakai `payload->>'kind'` (metadata datar di kolom
  `payload`, bukan `payload->'metadata'`).
- Uji live gateway: fixture Antigravity dibuat lewat `POST /v3/memories/add/` otomatis
  mendapat `metadata.kind=error_resolution`; fixture dihapus dan total `rafly` kembali 893.

### Latensi Embedding dan Add

Akar latensi `POST /memories`: official Mem0 2.2.1 meng-embed `parsed_messages` mentah yang
panjang sebelum ekstraksi LLM, lalu memanggil chat Gemini (1-4 dtk, kadang 503), lalu meng-embed
batch fakta; embedder lokal hanya 4 slot dengan antrean FIFO sehingga request pendek menunggu di
belakang input panjang. Perubahan yang dideploy:

- `llm_proxy.py`: `_PriorityEmbedQueue` single-worker daemon; input <=
  `MEM0_LOCAL_EMBED_LONG_THRESHOLD` (default 480 char) diprioritaskan (prioritas 0) sebelum
  input panjang (prioritas 1); `_trim_local_embed_text` memotong input > `MEM0_LOCAL_EMBED_MAX_CHARS`
  (default 2000 char) secara head 65% + tail 35%; `/health` melaporkan `embed_max_chars`,
  `embed_long_threshold`, `embed_queue_pending`. Antrean non-preemptive: job panjang yang sudah
  berjalan tidak dihentikan.
- Benchmark model lokal di VPS (CPU AVX-512, `llama-server`): Qwen3 Q8 (produksi) 100 tok
  357 ms / 768 tok 2368 ms / 2302 tok 12441 ms; Qwen3 Q4_K_M 169 ms / 1480 ms / 6639 ms;
  EmbeddingGemma 2 Q8 132 ms / 1201 ms / 6319 ms. Q4 dan Gemma ditolak karena cosine Q8-vs-Q4
  mean 0.972 / NN top1 0.867 dan MTEB multilingual Gemma 61.36 vs Qwen3 64.3; produksi tetap
  `Qwen3-Embedding-0.6B-Q8_0.gguf`. File kandidat sementara `/tmp/embed_candidates` dihapus.
- Label `settings.config_overrides.embedder.config.model` dikoreksi dari `gemini-embedding-001`
  ke `Qwen3-Embedding-0.6B`; `/v1/stats/` kini melaporkan embedder dan dims 768 dengan benar.
- Uji end-to-end pasca-deploy (2026-12-23, token gateway):
  `POST /v3/memories/add/` HTTP 10 ms, event `SUCCEEDED` 4,04 dtk (2 memori, `kind`
  terisi); `POST /memories` langsung 2,89 dtk; `POST /v1/memories/search/` 154-282 ms;
  `POST /search` kompat 234 ms. Semua fixture dihapus, total `rafly` kembali 893 (DB 908).

### Pemisahan `.env`

Secret operasional khusus Mem0 VPS (termasuk `MEM0_BACKUP_PASSPHRASE` dan
`MEM0_DASHBOARD_PRIVATE_URL`) dipindahkan ke `D:\opensource\mem0-public\.env` (gitignored;
contoh di `.env.example`). `.env` chat-bot tetap menyimpan key yang masih dipakai runtime
dashboard/monitor (`MEM0_VPS_URL`, `MEM0_SERVER_API_KEY`, `MEM0_INSTABOX_API_KEY`,
`MEM0_INSTABOX_MACHINE_ID`, `INSTABOX_API_KEY`, `INSTABOX_MACHINE_ID`, Supabase). Runner
`vps_exec.py` membaca kedua file env. Source canonical `server.py` dan `llm_proxy.py`
disinkronkan antara `D:\opensource\mem0-public\gateway\` dan
`D:\code\project\chat-bot-rebuild\scripts\mem0-vps\`.

## Alert Telegram dan Restore Drill Otomatis

Unit systemd terpasang (file sumber di `scripts/mem0-vps/`):

| Unit | Jadwal | Fungsi |
| :--- | :--- | :--- |
| `mem0-backup.timer` -> `mem0-backup.service` | harian 03:30 UTC | Backup lokal + enkripsi + upload Supabase (`backup.sh`) |
| `mem0-prune-logs.timer` -> `mem0-prune-logs.service` | harian 03:45 UTC | Prune `request_logs` > 30 hari |
| `mem0-restore-drill.timer` -> `mem0-restore-drill.service` | mingguan Minggu 04:15 UTC | Unduh objek offsite terbaru, verifikasi SHA256, dekripsi, restore kedua dump ke container `pgvector/pgvector:pg17` sementara, validasi jumlah users/api_keys/memories/vector ext, lalu hapus container |
| `mem0-backup-watchdog.timer` -> `mem0-backup-watchdog.service` | harian 05:00 UTC | Cek arsip lokal & offsite terakhir <= 26 jam, restore drill sukses <= 9 hari, timer aktif; kirim alert Telegram bila bermasalah (dedupe 12 jam) |
| `mem0-alert@.service` | dipicu `OnFailure=` | Kirim notifikasi Telegram untuk unit gagal (`backup`, `restore-drill`) |

Konfigurasi alert di VPS: `/data/mem0/alert.env` (`root:root`, mode `0600`) berisi
`TELEGRAM_BOT_TOKEN` dan `OWNER_CHAT_ID` (disalin dari `.env` laptop; contoh di
`scripts/mem0-vps/alert.env.example`). File ini tidak dimasukkan ke arsip backup/offsite.
Log: `/data/backups/mem0/alert.log`, `restore-drill.log`, `watchdog.log` (masing-masing
menyimpan 200 baris terakhir; `backup.log` menyimpan status `offsite=ok/failed`).

Bukti verifikasi 2026-12-18:

- `mem0-alert.py test` -> Telegram `send ok=True status=200` (`alert.log` 10:22:07Z).
- Jalur gagal teruji nyata saat drill pertama gagal karena bug env passphrase:
  `mem0-alert@restore-drill.service` mengirim alert (`10:22:10Z`) dan watchdog juga mengirim
  peringatan; lalu bug diperbaiki.
- Setelah perbaikan, `mem0-restore-drill.service` sukses (10:22:35Z):
  `restore-drill ok object=mem0/mem0-full-20261218-100741.tar.gz.enc bytes=543088 sha256=762328cc... users=1 api_keys=2 request_logs=991 alembic=006 cfg_overrides=1 memories=82 entities=23 vector_ext=1 duration_s=3.54`,
  container sementara bersih.
- `mem0-backup-watchdog.py` -> `watchdog ok backup=mem0-full-20261218-100741.tar.gz age_h=0.25 offsite_log=ok age_h=0.25 restore_drill ok age_h=0.0`.
- `systemd-analyze verify` bersih untuk semua unit baru; `mem0-backup.service` memiliki
  `OnFailure=mem0-alert@backup.service`. Timer aktif: backup next 03:32 UTC, prune 03:46 UTC,
  watchdog 05:02 UTC, restore drill Minggu 04:17 UTC.
- Catatan: alert "Restore drill Mem0 VPS GAGAL" yang mungkin terlihat di Telegram sekitar
  10:22 UTC adalah bagian dari uji jalur gagal saat setup, bukan kegagalan backup.

## Audit Auto-Memory (2026-12-18)

- Gateway publik: `/health` `200`, `/v1/stats/` total `86` memori, LLM `gemini-3.5-flash-lite`,
  embedder `gemini-embedding-001` `768` dims, versi `2.2.1`; `/v1/ping/` `200` (`keys: 1`, 4 model fallback).
  Distribusi scope: `61` memori legacy hasil migrasi + `25` memori `user_e82e08f590f5`
  (`project` 11, `video-studio` 9, lainnya 5); `0` scope mengandung `test`/`smoke`.
  Memori terbaru 10:13 UTC dari sync `video-studio`/`project`.
- Antigravity evidence DB: `6/6` flush berstatus `semantic-succeeded`; `pending/` kosong;
  operasi flush sukses (termasuk retry setelah kegagalan lama sebelum proxy). File
  `~/.gemini/config/plugins/mem0/mcp_config.json` berisi `CLAUDE_PROJECT_DIR=D:\code\project`
  (data dir diperbarui di bagian Scope Kanonik). Uji stdio `mcp_server.py`
  dari cwd folder plugin dengan env tersebut: `search_memories(query="mascot_cast")` mengembalikan
  memori `[video-studio Mascot & Cast Canon]` (3285 char), `isError=false`. Proses MCP Antigravity
  di-spawn ulang saat dibutuhkan, jadi pastikan Antigravity di-reload/restart setelah mengubah config.
- Codex/Cursor evidence DB di laptop belum berisi event (belum ada sesi baru); tidak ada file
  pending handoff yang tertinggal. Claude Code CLI dan Cursor belum terpasang.

## Scope Kanonik dan Migrasi Identitas (2026-12-18)

Identifier scope angka/hash diganti nama jelas yang konsisten di seluruh database, gateway, dan config harness.

| Dimensi | Nilai kanonik | Arti |
| :--- | :--- | :--- |
| `user_id` | `rafly` (profil utama), `mem0-cloud-demo` (15 memori sampel globex/acme-labs) | pemilik memori |
| `app_id` | `rafly-workspace`, `video-studio`, `porto-migrasi`, `chat-bot-rebuild`, `globex-api-client` | proyek/workspace |
| `agent_id` | `antigravity`, `sync`, `cloud-import`, `vps-import`, `opencode`, `codex`, `cursor`, `claude-code`, `dsh` | harness/asal penulisan |
| `run_id` | `video-studio`, `porto-migrasi`, `rafly-workspace`, `mem0-vps`, `agent-config`, `profil-karier`, `catatan-umum`, `analisis-workspace`, `demo-import` | pekerjaan aktif |

Distribusi akhir `86` memori (tidak ada yang dihapus):

- User: `rafly` 71, `mem0-cloud-demo` 15.
- App: `rafly-workspace` 35, `video-studio` 24, `globex-api-client` 15, `porto-migrasi` 9, `chat-bot-rebuild` 3.
- Agent: `cloud-import` 61, `sync` 20, `antigravity` 4, `vps-import` 1.
- Run: `video-studio` 24, `demo-import` 15, `profil-karier` 11, `porto-migrasi` 9, `rafly-workspace` 9, `agent-config` 8, `catatan-umum` 4, `analisis-workspace` 3, `mem0-vps` 3.
- `56` baris `memories_entities` ikut dimigrasikan tanpa konflik (`rafly|sync|video-studio` 18, `rafly|sync|rafly-workspace` 15, `rafly|antigravity|porto-migrasi` 15, `rafly|antigravity|mem0-vps` 8).
- `session_id` asli (`8da5e14e-5134-4146-9d88-28e20801e7ae`) dipertahankan di metadata 4 memori Antigravity; `run_id` menjadi label pekerjaan. Field lama `project_id`/`organization_id` cloud dihapus, `author` lama menjadi `rafly`.

Backup sebelum migrasi (dibuat dan divalidasi `pg_restore --list`, 27 entri):

- `/data/backups/mem0/pre-scope-migration-20261218-110747.dump` (583.729 byte, SHA-256 `e151799cfb697c0717df6a6bd229ad9ffedbf775ff9321e3bbe4568cfa4856e4`).
- Backup penuh pra-migrasi: `/data/backups/mem0/mem0-full-20261218-110748.tar.gz`.
- Backup gateway lama: `/data/backups/mem0/server.py.pre-scope-rename.bak`.

Gateway `scripts/mem0-vps/server.py` (deployed SHA-256 `bd2cc5ca1b4884dc4412352e5c9ca30e526f4e745ced90b13d022f89e149049e`,
termasuk cache `/configure` dan route `/v1/requests/`):

- `add_memories`: memetakan alias user/app/agent, mengubah `agent_id` hash (`local-*`/`*-<10hex>`) menjadi nama harness dari `source`/`X-Application`, menjadikan `run_id` label proyek/pekerjaan, dan menyimpan ID sesi di `metadata.session_id`. Default app tanpa konteks (mis. DSH) = `rafly-workspace`.
- `_platform_search` / `list_memories`: alias lama tetap dilayani (`user_e82e08f590f5`/`12763525`/`12758049` -> `rafly`, `12763252` -> `mem0-cloud-demo`, `project` -> `rafly-workspace`, `Raflyf-chat-bot` -> `chat-bot-rebuild`, `Raflyf-RaflyfPorto` -> `porto-migrasi`, dll.). Filter `app_id=rafly-workspace` dibuka menjadi lintas proyek milik user agar pencarian dari workspace root tidak false-empty. Filter `run_id=<id sesi>` mencocokkan `run_id` atau `metadata.session_id`.
- `/v1/stats/` sekarang juga mengembalikan facet `apps`.

Config harness yang diperbarui:

- Windows User env: `MEM0_USER_ID=rafly` (tanpa `MEM0_APP_ID` global; app mengikuti proyek).
- `~/.mem0/config.json`: `defaults.user_id` dan `platform.default_user_id` = `rafly`.
- `~/.mem0/project_map.json` (baru): map path/remote-hash 15 repo di `D:\code\project` ke nama proyek; root `D:\code\project` -> `rafly-workspace`, `video-studio` -> `video-studio`, `chat-bot-rebuild` -> `chat-bot-rebuild`, `porto-migrasi` -> `porto-migrasi`, dst.
- Antigravity `~/.gemini/config/plugins/mem0/mcp_config.json`: `MEM0_USER_ID=rafly`, `MEM0_CODE_DATA_DIR=C:\Users\RaflyF\.gemini\antigravity\plugin_data\mem0` (sebelumnya menunjuk folder kosong), `CLAUDE_PROJECT_DIR=D:\code\project`.
- Codex `~/.codex/config.toml` `[mcp_servers.mem0.env]`: `MEM0_USER_ID=rafly`, `CLAUDE_PROJECT_DIR=D:\code\project`.
- Cursor `~/.cursor/mcp.json` env mem0: `MEM0_USER_ID=rafly`, `CLAUDE_PROJECT_DIR=D:\code\project`.
- Claude `~/.claude/settings.json` env: `MEM0_USER_ID=rafly`.
- DSH `~/.dsh/profiles/desktop/cordis.patch.yml`: `userId: "rafly"`.

Bukti verifikasi pasca-migrasi (gateway `http://127.0.0.1:8000`, 2026-12-18):

- `/v1/stats/` total `86`; facet user/app/agent/run sesuai tabel di atas; 0 sisa scope lama di kolom scope; 0 `project_id`/`organization_id`.
- 12 kasus pencarian (filter Antigravity lama/baru, memory_core video-studio, OpenCode `Raflyf-chat-bot`/`Raflyf-RaflyfPorto`/`project`, DSH user-only, alias demo `12763252`, sesi lama via `session_id`, `run_id=mem0-vps`, workspace root lintas proyek) semuanya `200` dengan hasil.
- Uji tulis `infer=false` dengan scope lama (`user_e82e08f590f5`, `agent_id=local-project-508d43bcb8`, `app_id=project`, `run_id=ses_probe_scope_123`) tersimpan sebagai `rafly | rafly-workspace | antigravity | rafly-workspace` dengan `metadata.session_id=ses_probe_scope_123`, ditemukan lewat filter run sesi, lalu dihapus; total kembali `86`.
- Uji stdio `mcp_server.py` (env `MEM0_USER_ID=rafly`): root Antigravity (`glass blur portfolio landing page`), Codex/Cursor (`Mem0 VPS migration API URL`), cwd `video-studio` (`Mascot Cast Canon`), cwd `porto-migrasi` (`portfolio landing page glass blur`), cwd `chat-bot-rebuild` (`Mem0 VPS migration fallback`) semuanya mengembalikan memori nyata, tanpa `"No matching memories found"`.
- Jalankan ulang/restart OpenCode, Antigravity, Codex/Cursor/DSH agar proses MCP/hook memuat env dan `project_map.json` baru; alias gateway menjaga proses lama tetap menemukan memori selama transisi.

## Autostart dan Keepalive

- Container official memakai `restart: unless-stopped`; Docker service enabled.
- `mem0-server.service`, `mem0-backup.timer`, `mem0-prune-logs.timer`, `mem0-restore-drill.timer`, `mem0-backup-watchdog.timer` berstatus `enabled`.
- Dashboard aplikasi (`src/baileys_backup_web.ts`, `src/api-handlers/cron/reminders.ts`)
  sudah memanggil keepalive dan auto-resume untuk `mem0` (`MEM0_KEEPALIVE_LEASE_ID`,
  `getVpsDepsForKind('mem0')`); toggle ada di kartu Mem0 pada dashboard web.
- Verifikasi auto-resume InstaBox (2026-12-19): `__mem0_vps_state.json` mencatat
  `autoResumeEnabled: true`, `lastResumeAttemptAt: 1797676751` (`2026-12-19T10:39:11Z`),
  `lastResumeSource: cron`, HTTP `202`; machine `m_agrark327krfkeeiysvmqvw4i4` `running`
  dengan `runStartedAt 2026-12-19T10:39:11.881317Z` dan `autoSuspendAfterSeconds: 1800`.
  Machine Baileys (`m_agq7ntihvch5wkk7jz6xvjicji`) juga `running` lewat cron
  (`lastResumeAttemptAt: 1797682869` / `12:21:09Z`, `runStartedAt 12:21:10Z`). Pemanggilan
  cron live mengembalikan `ok: true`, `vps_monitor.state: running`, `baileys_auto_resume:
  already_running`, `mem0_auto_resume: already_running`; flag keepalive lease keduanya sedang
  `enabled: false`, sehingga auto-resume cron adalah jalur pemulihan yang aktif.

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
| OpenCode | Aktif (plugin V2 termuat; tool live; auto-capture event-driven; mid-run self-learning + compaction flush ditambahkan dan diuji integration 2026-12-19, perlu restart OpenCode untuk aktif di proses berjalan) | `~/.config/opencode/opencode.json`, `~/.config/opencode/vendor/mem0-opencode-plugin` (`@mem0/opencode-plugin` v0.4.1 + adapter V2 lokal; helper `dist/capture.js`, `dist/capture-state.js`, `dist/auto-capture.js`) | Adapter V2 dimuat OpenCode 2.6.3/Bun; 10 tool native terdaftar; auto-capture berlangganan 12 event V2 (`session.execution.*`, `session.step.*`, `session.tool.*`, `session.compaction.started`, `session.idle`), menduplikasi hash lintas instance lewat `~/.mem0/opencode-capture-state.json`, dan memanggil `legacy.tool.add_memory.execute({text, messages, metadata, infer:true})`; uji live versi sebelumnya menulis 3 memori fixture lalu dibersihkan sampai total 93; integration test baru lulus (`ALL AUTO-CAPTURE TESTS PASSED`, 5 skenario) |
| Antigravity | Plugin official 0.3.3 terpasang; terverifikasi pra-migrasi; belum ada sesi live pasca-migrasi | `~/.gemini/config/plugins/mem0` (hooks `PreInvocation`, `PostToolUse`, `Stop`), data dir `~/.gemini/antigravity/plugin_data/mem0` | 79 events (04:24–10:13Z), 6 flush `semantic-succeeded`, 4 memori `agent_id=antigravity` (`source=antigravity_plugin`, 09:35–10:06Z), `retrievals=0`; proses tidak berjalan saat audit 11:40Z; perlu restart + sesi baru untuk bukti live pasca-migrasi |
| Codex CLI/Desktop | Hook/konfigurasi official 0.3.3 + trust terpasang; belum ada event live | `~/.codex/plugins/mem0`, `~/.codex/hooks.json`, `~/.codex/config.toml` (`[mcp_servers.mem0]`, `[hooks.state]` trust 8 hook mem0) | Smoke test pra-migrasi OK (`hooks/list` 23/23 `trusted`, MCP `search_memories`); `~/.mem0/codex-plugin/evidence.sqlite3` `events=0` saat audit 11:40Z; app tidak berjalan |
| Claude Code CLI | File disiapkan, CLI belum terpasang | `~/.claude/plugins/marketplaces/mem0-plugins`, cache plugin, `~/.claude/settings.json`, data dir `~/.claude/plugins/data/mem0-mem0-plugins` | Hook/perintah diuji manual; belum ada binary `claude` untuk uji aplikasi penuh |
| Cursor | Tidak terpasang | `~/.cursor` hanya sisa direktori; `~/.mem0/cursor-plugin` | Tidak diuji end-to-end; evidence DB cursor `events=0` |
| DSH (DeepSeek Harness) | Plugin official `@mem0/deepseek-plugin` 0.3.2 terkonfigurasi; app tidak berjalan | `~/.dsh/profiles/desktop/cordis.patch.yml` (`userId: "rafly"`, `autoRecall: true`, `autoCapture: true`, host gateway VPS; API key di config, jangan dicetak) | Belum ada event/uji live; perlu buka DSH untuk verifikasi |

Catatan operasional plugin:

- Restart aplikasi harness (Antigravity/Codex/OpenCode) setelah mengubah env User Windows
  `MEM0_API_KEY` / `MEM0_API_URL` agar proses baru mewarisi nilai terbaru.
- OpenCode 2.6.3 memakai loader plugin V2 yang mensyaratkan `export default { id, setup }`.
  `@mem0/opencode-plugin` 0.4.1 upstream hanya mengekspor plugin V1 `(ctx) => hooks`, sehingga
  gagal dimuat (`Plugin must export a default definition with an id and an effect or setup function`).
  Adapter lokal di `~/.config/opencode/vendor/mem0-opencode-plugin/dist/index.js` memanggil logika
  upstream (`dist/legacy.js`, hasil rename `index.js` asli) dan mendaftarkan hook V2:
  `prompt` (recall + nudge), `context`/`generate` (injeksi `## Mem0 Memory Context`),
  `execute.before`/`execute.after`, `compaction`, serta 10 tool via `ctx.tool.transform`.
  Tutup/restart OpenCode bila hot-reload watcher tidak memuat ulang; backup upstream 0.4.1 ada di
  `%TEMP%\opencode\mem0-opencode-plugin-v044-backup\`.
- Perilaku auto-memory OpenCode (update mid-run 2026-12-19): setiap prompt user tetap mencari memori
  relevan dan menyuntikkan konteks; adapter berlangganan event V2 lewat `ctx.event.subscribe`:
  `session.execution.started/succeeded/failed/interrupted`, `session.idle`,
  `session.compaction.started`, `session.step.ended/failed`,
  `session.tool.input.started/called/failed/success`. Logika orkestrasi ada di
  `dist/auto-capture.js`; helper murni di `dist/capture.js`; dedupe persisten di
  `dist/capture-state.js` (`~/.mem0/opencode-capture-state.json`, override
  `MEM0_CAPTURE_STATE_FILE`; 600 hash / 14 hari / 80 sesi terakhir).
  1. **Self-learning mid-run** (`capture_mode: self_learning`, `kind: error_resolution`):
     `session.tool.failed` menyimpan rantai kegagalan (tool, input, error); kegagalan berikutnya
     pada batch paralel digabung, success di step berbeda (atau jeda >= 1,2 dtk) memicu capture
     `tool.recovery` setelah debounce 0,7 dtk. Jika belum ada success, `session.step.ended` yang
     berisi catatan perbaikan (`FIX_NOTE_RE`) memicu capture `step.fix_notes`. Payload
     `buildSelfCorrectionPayload` + `SELF_CORRECTION_INSTRUCTIONS` memuat error, input, catatan
     agen, dan bukti tool sukses; metadata `type: auto_capture`, `source: opencode`,
     `capture_mode: self_learning`, `trigger`, `phase: during_execution`, `failed_tool`.
  2. **Progress per step** (`capture_mode: incremental_step`, `phase: during_execution`):
     `session.step.ended` mengambil `ctx.session.context`, memilih pesan asisten baru setelah cursor
     sesi (hash belum terlihat), lalu menyimpan bila ada sinyal error/fix/verifikasi kuat, atau
     akumulasi >= 2 pesan dengan sinyal learning, atau >= 4 step, atau >= 60 dtk sejak capture
     terakhir; cooldown 6 dtk dan instruksi `INCREMENTAL_CAPTURE_INSTRUCTIONS`.
  3. **Flush sebelum compaction** (`capture_mode: pre_compaction` + `session_digest`,
     `phase: before_compaction`): `session.compaction.started` membatalkan timer step/final,
     segera membaca konteks pra-kompaksi, menulis self-correction tertunda, progress baru, dan
     digest paksa bila >= 4 turn / >= 1500 karakter. Ini mencegah learning hilang oleh compaction.
  4. **Fallback akhir eksekusi** (`capture_mode: exchange`, `phase: end_of_execution` atau
     `failed_execution`): `session.execution.succeeded` / `session.idle` (debounce 1,2 dtk) dan
     `session.execution.failed/interrupted` (debounce 0,5 dtk) menulis sisa progress + exchange
     terakhir yang belum tercatat, lalu digest sesi multi-turn (`capture_mode: session_digest`,
     tiap +3 turn, `kind: session_summary`, `type: session_summary`; dapat dimatikan dengan
     `MEM0_SESSION_DIGEST=0`). `legacy.js` menerima `messages[]` + `custom_instructions`.
  Dedupe SHA-256 (`claim` sebelum panggilan LLM, `release` bila capture gagal) mencegah ekstraksi
  ganda dari event ganda, restart, atau beberapa instance plugin; cursor `lastAssistantId`,
  `seenAssistantHashes`, `lastDigestTurns` disimpan per sesi. Gateway memetakan `source: opencode`
  -> `agent_id: opencode`, `app_id` proyek/workspace -> `app_id` kanonik, `run_id` = label app, dan
  mempertahankan `metadata.session_id`.
  Uji live versi sebelumnya (2026-12-19) lewat Bun + plugin asli menulis memori teknis kaya lalu
  seluruh fixture dibersihkan sampai total 93. Audit lanjutan menemukan 31 memori duplikat
  (`ses_d7343ce36ffdIVKDp1sIp4UdHs`, 14:28:49–14:29:03Z) akibat capture akhir berulang tanpa state
  persisten; semuanya dihapus dan total kembali 93 (rafly 78 + mem0-cloud-demo 15). Versi mid-run
  diuji integration via Node (5 skenario: self-correction `tool.recovery`, `step.fix_notes`,
  incremental step, compaction flush + digest, dedupe lintas instance, retry setelah gagal) dan
  `bun -e import('./index.js')` sukses. Restart OpenCode agar proses memuat `dist/index.js` baru.
- Status provenance VPS per 2026-12-18 ~11:40Z: 86 memori dengan `agent_id` `cloud-import` 61,
  `sync` 20, `antigravity` 4, `vps-import` 1; `created_at` terbaru 10:13:10Z dan 0 memori baru
  setelah 10:30Z. Belum ada auto-capture live pasca-migrasi dari harness mana pun; state berasal dari
  import cloud, sync video-studio, dan 4 memori Antigravity pra-migrasi. Harness selain OpenCode tidak
  sedang berjalan saat audit, sehingga belum bisa disebut terverifikasi live pasca-migrasi.
- Kuota LLM/embedding (official Mem0 2.2.1 + proxy): setiap `add(infer=true)` memakai 1 panggilan
  chat ekstraksi fakta (single call, `main.py:942-964`) + 1 embedding query untuk retrieval memori
  lama (`main.py:927`) + 1 embedding batch untuk fakta terekstrak (`main.py:996`); jika tidak ada
  fakta terekstrak, batch embedding dilewati. Proxy memakai 8 key rotasi + 4 model fallback. Log
  48 jam per 2026-12-18 ~11:40Z: 22 chat attempt (10 sukses 200; 12 failover 404/429/503 yang
  dialihkan ke key/model lain) dan 237 embedding attempt semuanya 200; distribusi embedding
  27–31 per key; 0 baris ERROR. Kuota tetap terbatas: jika semua key/model kena limit, `add`
  gagal dan tidak ada retry otomatis di gateway selain retry plugin.
- Paritas dengan repo resmi `mem0ai/mem0`: inti self-hosted memakai server resmi v2.2.1 (alur
  `Memory.add` resmi: retrieval -> 1 LLM extraction -> batch embedding -> hash dedup -> persist),
  Postgres pgvector, dashboard resmi private, dan plugin resmi repo yang sama (Antigravity/Codex/
  Claude 0.3.3, DSH `@mem0/deepseek-plugin` 0.3.2, OpenCode 0.4.1). Lapisan lokal non-upstream:
  gateway `server.py` (alias scope, `session_id`, workspace lintas proyek, stats, async add),
  `llm_proxy.py` (rotasi 8 key Gemini + fallback model), dan adapter V2 OpenCode `dist/index.js`.
- Plugin plugin v0.3.3 membatasi flush 5 attempt per packet dan menyimpan handoff di
  `<plugin_data_dir>/pending/`; handoff yang gagal di-retry saat `session-start` berikutnya.
- Codex hooks memakai path absolut Python Windows dan `--plugin-data-dir C:\Users\RaflyF\.mem0\codex-plugin`;
  trust hash dihitung Codex dari definisi hook (`hooks/list` -> `currentHash`) dan disimpan di
  `[hooks.state.'C:\Users\RaflyF\.codex\hooks.json:<event>:<group>:<handler>']`.
- Verifikasi cepat lokal:
  - `codex mcp list` / `codex mcp get mem0`
  - Buka `codex app-server` lalu panggil `hooks/list` untuk memastikan semua hook `trusted`.
- Data uji/smoke plugin selalu dihapus setelah verifikasi (`DELETE /v1/memories/?user_id=...`).
  Memori produksi pasca-migrasi scope kanonik 2026-12-18: 86 item (`user_id=rafly` 71,
  `user_id=mem0-cloud-demo` 15; `app_id`: `rafly-workspace` 35, `video-studio` 24,
  `globex-api-client` 15, `porto-migrasi` 9, `chat-bot-rebuild` 3); tidak ada sisa scope test/smoke
  maupun identifier angka/hash di field scope.

## File Repo Terkait

- `scripts/mem0-vps/server.py`: gateway FastAPI (normalisasi scope, `/search` dual-auth, async add, inferensi `metadata.kind` saat plugin tidak mengirimnya).
- `scripts/mem0-vps/llm_proxy.py`: proxy internal OpenAI-compatible: embedding 100% lokal `Qwen3-Embedding-0.6B` Q8_0 (MRL `768d` + L2, trim head+tail 2000 char, antrean prioritas single-worker) + chat fallback rotasi 8 key Gemini/4 model.
- `scripts/mem0-vps/backup.sh`, `offsite.env.example`, `mem0-backup.service`, `mem0-backup.timer`, `mem0-prune-logs.service`, `mem0-prune-logs.timer`: unit backup/prune VPS dan contoh konfigurasi backup offsite Supabase.
- `scripts/mem0-vps/mem0-alert.py`, `mem0-alert@.service`, `alert.env.example`: alert Telegram untuk unit gagal.
- `scripts/mem0-vps/mem0-restore-drill.py`, `mem0-restore-drill.service`, `mem0-restore-drill.timer`: restore drill mingguan dari backup offsite Supabase.
- `scripts/mem0-vps/mem0-backup-watchdog.py`, `mem0-backup-watchdog.service`, `mem0-backup-watchdog.timer`: watchdog kesegaran backup lokal/offsite dan restore drill.
- `scripts/mem0-vps/bridge.py`: fallback exec dashboard (tetap dipertahankan).
- `src/mem0_vps.ts`, `src/api-handlers/mem0.ts`, `src/components/dashboard/Mem0MemoriesPanel.tsx`: klien dan halaman Memori Mem0 di dashboard web.

## Public Repo, MSI, dan Mem0 Monitor Desktop (2026-12-19)

Repo publik: `https://github.com/Raflyf/mem0` (branch `main`, tag rilis `v0.1.0`), berisi base
self-hosted resmi Mem0 v2.2.1 + patch dashboard/API + gateway + `deploy/` + desktop monitor Rust +
skrip setup VPS + workflow GitHub Actions. Salinan kerja lokal ada di `D:\opensource\mem0-public`.
Konten: `README.md` (instalasi clone/VPS/desktop/MSI/konfigurasi/troubleshooting), `LICENSE` MIT,
`patches/mem0-selfhosted-custom.patch` (diff dashboard/API terhadap upstream `94c3fe9`),
`gateway/` (`server.py`, `llm_proxy.py`, `.env.example`), `deploy/` (Compose, Dockerfile,
`mem0-server.service`, `official.env.example`), `packaging/wix` + `assets` (ikon), `scripts/`
(`setup-vps.sh`, `build-msi.ps1`), `.github/workflows/release.yml`.

Desktop monitor (`mem0-monitor`, Rust 1.100 + eframe/egui 0.38, x64 Windows):
- Config `%APPDATA%\Mem0Monitor\config.json` (gateway URL + API key; opsional InstaBox API key +
  machine ID; `refresh_secs`, `auto_refresh`). Env seed `MEM0_MONITOR_URL`/`MEM0_MONITOR_API_KEY`.
- UI instrumen kustom: rail navigasi ikon prosedural, header live clock + status pulsa + ring
  refresh + switch auto-refresh, kartu statistik dengan sparkline, grafik aktivitas tulis 14 hari
  (hover per hari), ledger memori dengan filter user/agent/app + sort + pencarian `/`, trace request
  dengan filter method/status + bar latency skala log + persentil, entity index dengan distribusi
  tipe, inspector samping untuk memori/request/entity (metadata JSON, copy ID/path/text), dan
  Settings dengan validasi + simpan. Shortcut `1`–`5`, `/`, `R`, `Esc`. Ukuran default
  `1120x600` logical (muat layar 1366x768 / 125% scaling); seluruh tab dan drawer diuji live pada
  2026-12-19 via PrintWindow + input keyboard/mouse.
- Verifikasi: `cargo test --release` 4/4 lulus; `mem0-monitor.exe --selftest` mengembalikan
  `conn: Online`, `health_version: 2.2.1`, `total: 93`, `memories_loaded: 93`,
  `requests_loaded: 200`, `entities_loaded: 17`, `vps_state: running`, `errors: []`, exit 0.
- Build: `cargo build --release --locked --manifest-path desktop/Cargo.toml`; MSI lokal via
  `pwsh scripts/build-msi.ps1` (butuh WiX 5.0.2). CI `.github/workflows/release.yml` dipicu tag
  `v*` atau `workflow_dispatch` (`release=true`), membangun `Mem0Setup.msi` +
  `Mem0Monitor-portable-0.1.0-win64.zip` lalu mempublikasikan GitHub Release.
  Release: `https://github.com/Raflyf/mem0/releases/tag/v0.1.0`.

Catatan alamat dashboard: `mem0vps.instabox.tech` tidak dapat dibuat lewat InstaBox saja karena URL
port publik diturunkan dari machine ID (`m_agrark327krfkeeiysvmqvw4i4`); untuk nama kustom perlu
reverse proxy/domain sendiri di depan port gateway/dashboard.


## Intelligence Layer Gateway, Desktop v0.1.3, dan Upgrade Plugin (2026-12-23)

### Gateway: paket ekstensi `mem0_ext` + read-model Postgres

- Kode gateway publik sekarang dipecah: `gateway/server.py` + paket `gateway/mem0_ext/`
  (`config.py`, `storage.py`, `chunker.py`, `documents.py`, `intelligence.py`, `security.py`).
  Mirror di `scripts/mem0-vps/server.py`, `scripts/mem0-vps/mem0_ext/`, `requirements.txt`, dan
  `gateway.env.example` sudah disinkronkan.
- Read-model langsung ke Postgres (`public.memories`) tanpa batas 1000 baris, cache TTL
  `MEM0_READ_CACHE_TTL` (default 20 detik) + invalidasi pada mutasi; fallback ke upstream API
  (`upstream-capped`) bila DB gagal. Storage ekstensi memakai schema `mem0_ext` di Postgres
  (role terbatas `mem0_gateway`: LOGIN, SELECT `public.memories`, pemilik schema `mem0_ext`) atau
  SQLite `MEM0_EXT_DB_PATH` bila DSN tidak diisi.
- Fitur baru gateway: route `/v1/profile/` (deterministik static/dynamic + buckets, tanpa LLM),
  `/v1/context/` org/scope yang digabung ke prompt add, `/v1/documents/` + `/v1/documents/search/`
  (chunking deterministik, embedder lokal 1024 dim, hybrid lexical+pgvector), relations
  (`updates`/`duplicate`/`extends`/`derives`/`linked`) + `/v1/review/` (approve/decline),
  semantic forget dua langkah (`/v1/forget/preview/` dry-run lalu `/v1/forget/execute/` dengan
  `confirm: true`), `/v1/graph/`, `/v1/audit/`, scoped API key `m0k_...` (SHA-256 hash, scope
  `read/write/delete/admin`, opsional `user_id`/`app_id`, master key tetap penuh), dan dreaming
  worker opt-in (`MEM0_DREAMING_ENABLED=false` default; hanya membuat saran review, tidak
  menghapus/menggabungkan memori).
- Search enrichment tanpa panggilan LLM tambahan: filter superseded/declined, dedupe shingle,
  diversity per kind, recency boost, `max_chars`, `max_total_chars`, `compact`, `include.related`,
  dan `search_mode` (`memories`/`chunks`/`hybrid`). Bila upstream search gagal gateway membalas
  `503` + `Retry-After: 5` (bukan hasil kosong menyesatkan).
- Variabel env baru (nama saja; nilai rahasia ada di `/data/mem0/mem0.env` mode 600):
  `MEM0_DB_DSN`, `MEM0_EXT_DB_PATH`, `MEM0_EMBED_URL`, `MEM0_EMBED_DIMS=1024`,
  `MEM0_EMBED_MODEL`, `MEM0_EMBED_API_KEY` (opsional), `MEM0_READ_CACHE_TTL`,
  `MEM0_DEFAULT_USER_ID`, `MEM0_DEFAULT_APP_ID`, `MEM0_DREAMING_ENABLED`,
  `MEM0_RELATION_MAX_ITEMS=5000`, `MEM0_PROFILE_CACHE_TTL`.
- Deploy VPS 2026-12-23: backup pra-perubahan di
  `/data/backups/mem0/pre-ext-20261223-124733/` (`server.py`, `mem0.env`, `docker-compose.yml`,
  `postgres.dump`); `psycopg 3.3.10` masuk `/data/mem0/venv`; `embed_local` dipublish ke
  `127.0.0.1:8011`; `mem0_ext/` disalin ke `/data/mem0/mem0_ext`; `mem0-server.service` restart
  dan live.
- Verifikasi live: `/health` `status=ok`, `storage.extension_backend=postgres`,
  `read_model.enabled=true`; dokumen/embedder melaporkan dimensi 1024; daftar memori total 933;
  `/v1/memories/search/` 200 (~146 ms); `/v1/profile/` static 4/dynamic 4 + buckets; context
  PUT/GET/DELETE; dokumen create (2 chunk, `ready`) -> search -> hybrid -> delete; forget preview
  dry-run; scoped key read-only list 200 (680 baris sesuai scope), write 403, revoke 401; audit log
  mencatat aksi; route legacy `/v1/ping/`, `/v1/requests/`, `/v1/history/`, `/v1/entities/`,
  `/v1/stats/` tetap 200. Fixture uji (dokumen, key, context) sudah dibersihkan; satu forget preview
  test tidak dieksekusi.
- Unit test: `python -m unittest discover -s tests -t .` di `gateway/` -> 46 test OK
  (chunker, profile, relations, security, gateway API).

### Desktop Monitor v0.1.3

- Perbaikan UI P0/P1: pemilihan warna teks di atas aksen kini lewat rasio kontras WCAG (bukan
  threshold luminance lama), ambient layer pindah ke `Order::Background`, ghost button memakai
  placeholder color, `fit_chars`/`truncate` menyertakan `...` dalam budget, masthead/section
  header/kv row dibatasi budget, bar Ingest Mix tidak lagi menimpa teks; layout kolom tetap.
- Tab baru `Intel` (`5`): kartu Profile, Context, Review Queue (approve/decline), Relations, dan
  Documents; data diambil read-only dari `/v1/profile/`, `/v1/context/`, `/v1/documents/`,
  `/v1/relations/`, `/v1/review/`. Shortcut tab kini `1`–`6` (Settings `6`).
- Verifikasi: `cargo test --quiet` -> 11 test OK; `cargo build --release --quiet` sukses
  (warning deprecated egui saja). Versi `0.1.3` (Cargo.toml/Cargo.lock/README); rilis MSI melalui
  GitHub Actions `.github/workflows/release.yml` saat tag `v0.1.3` dipush.
- Perbaikan 6 tema + kontras teks diuji lewat unit test baru (`accent_text_keeps_contrast`,
  `truncate_respects_budget`).

### Upgrade plugin/harness (OpenCode, Codex, Antigravity, DSH)

- Redaksi `<private>...</private>` (termasuk tag berspasi, multiline, self-closing, dan blok tak
  tertutup) diterapkan di choke point capture/recall:
  - OpenCode V2 adapter: modul baru `dist/privacy.js`; `capture.js`, `index.js`, dan metadata
    auto-capture `legacy.js` memakai redaksi + metadata identitas repo. Tool input/output,
    prompt, transform messages, compaction, dan recall disaring; blok memori dideduplikasi
    (per baris bullet, lintas prompt) dan dibatasi 6000 char.
  - Python core bersama (Codex & Antigravity): `redact()` sekarang menghapus blok `<private>`
    sebelum pola secret; `format_context()`/`bounded()` otomatis memakai redaksi yang sama.
  - DSH `@mem0/deepseek-plugin`: `SECRET_PATTERNS` ditambah redaksi `<private>`; output memori
    ikut disaring.
- Injeksi profile: plugin Python (hook `UserPromptSubmit`), OpenCode (context hook), dan DSH
  (system-prompt assemble) mengambil `GET /v1/profile/?user_id=...` secara fail-open (timeout
  pendek) dan menambahkan blok `## Mem0 Profile` (maks 6 item) — di Antigravity sekali per sesi,
  di Codex saat prompt pertama, di OpenCode/DSH dilengkapi lazy setelah recall.
- Identitas repo: write plugin Python (flush + `save_memory_direct`), OpenCode (add tool,
  auto-capture, legacy fallback), dan DSH kini mengirim metadata `repo_id`, `project_id`,
  `repo_root`, `remote_hash` (DSH juga `app_id`). Filter shared lane Python memakai
  `metadata.project_id` ber-anchor `user_id` (plus lane lama `agent_id=project_id` untuk
  kompatibilitas), selaras dengan rewrite gateway yang memetakan `agent_id` hash lama ke nama
  harness. `unseen` dipindah sebelum slicing `result_limit` (overfetch 2x, maks 20) di kedua core
  Python, sehingga memori yang sudah tampil tidak menghabiskan kuota hasil.
- Opsi opt-in `MEM0_CODE_SKIP_SUBAGENTS=1` dan `MEM0_CODE_SKIP_HEADLESS=1` di `hook_runner.py`
  melewati hook subagent/headless (payload ber-`agent_id`/`subagent`/`headless`/sumber
  `exec|cron|automation`).
- Antigravity: `hooks.json` mem-pin `--plugin-data-dir "C:\Users\RaflyF\.gemini\antigravity\plugin_data\mem0"`
  untuk ketiga hook; `adapter.py` menerima argumen tambahan tersebut dan meng-set env data dir
  sebelum hook_runner berjalan (data live dan MCP kini satu direktori).
- Verifikasi plugin: kompilasi Python 5 file OK; `node --check` 5 file JS OK; unit test helper
  OpenCode (redaksi, dedupe/cap, profile, identitas repo) OK; test Python kedua core (redaksi,
  metadata repo, filter shared lane, profile mock, skip flags) OK. Restart OpenCode/Antigravity
  agar proses memuat kode baru.

## ext v1.2.0, Benchmark Akurasi, Scoped Keys, dan Restore Drill (2026-12-24)

### Gateway `ext v1.2.0` (`fe6a917`)

Deploy produksi dari `/data/mem0/{server.py,llm_proxy.py,mem0_ext/config.py,mem0_ext/intelligence.py}` (backup pra-deploy: `/data/backups/mem0/pre-v12-20261224-001057`). Perubahan utama (0 LLM call tambahan, 0 data dihapus):

- `strict_workspace_scope` (`MEM0_EXPAND_WORKSPACE_APP=false` default): menghentikan `_expand_workspace_app()` menghapus filter `app_id="rafly-workspace"`, sehingga memori proyek lain tidak lagi bocor.
- `kind_normalization` (`MEM0_NORMALIZE_MEMORY_KIND=true` default): mereklasifikasi `error_resolution` tanpa sinyal error/bug/fix/HTTP (`400..504`, `E####`) secara konservatif tanpa memutasi `public.memories` (`metadata.raw_kind` disimpan).
- `version_freshness` (`MEM0_VERSION_FRESHNESS=true` default): mendemote memori rilis lama pada track `(subject, major)` yang sama (termasuk alias `"Desktop version v0.1.7"` ketika terkait Mem0/MCP), kecuali query meminta versi spesifik, `as_of`, atau kata riwayat.
- Hybrid RRF (`lexical_hybrid_fuse`): word-boundary regex untuk token pendek polos (`<=4` karakter) dan pengalian `_rrf_score` pada `recency_boost` + `version_freshness`.
- `llm_proxy.py`: batas runtime terverifikasi `CHAT_ATTEMPT_TIMEOUT=18.0`, `CHAT_TOTAL_DEADLINE=45.0`, `MODEL_COOLDOWN_SECONDS=90.0` (tanpa env override).

### Hasil `gateway/tests/bench_accuracy.py` (Live Before vs After)

| Metrik | Sebelum (`ext v1.1.0`) | Sesudah (`ext v1.2.0`) |
| :--- | :--- | :--- |
| `corpus_total` (saat uji) | `997` | `1000` (live terbaru `1020`, `API_TOTAL > 1000` tanpa cap) |
| `error_resolution_misclassified` | `89 / 422` (`21.09%`) | `0 / 335` (`0.00%`) |
| `workspace_leaked` (`Noise@5`) | `14 / 45` (`31.11%`) | `0 / 45` (`0.00%`) |
| `Recall@5` | `0.8667` (`13/15`) | `0.9333` (`14/15`; 1 miss `'scoped key'` = `0` baris di korpus) |
| `MRR@5` | `0.8000` | `0.9000` |
| `top_release_versions` | `0.1.5, 0.1.5, 0.1.3, 0.1.5, 0.1.1` | `0.1.6, 0.1.5, 0.1.5` (`stale_demoted_explain: 6`) |
| `search_p50_ms` / `search_p95_ms` (HTTPS publik) | `1147.7` / `3886.3` | `1006.6` / `1647.4` (latensi sisi server `60-136 ms`) |
| `post_memories` `p50` / `p95` / `max` | `4361.6` / `27967.2` / `64579.0` (`n=27`) | `3667.3` / `9225.0` / `9225.0` (`n=9`) |

### Migrasi Scoped Keys `m0k_...` (2026-12-24)

Harness aktif lokal telah dipindahkan dari master key ke scoped key `["read", "write"]` yang terkunci ke `user_id="rafly"`, `app_id=null` (tanpa izin `delete` atau `admin`):

- `laptop-ag-opencode-cli` (`key_b8e1219df2c34c1d`): `HKCU\Environment\MEM0_API_KEY` + `~/.mem0/config.json` (Antigravity hooks/MCP, OpenCode, `@mem0/cli`).
- `dsh-harness` (`key_323e02bac8554ee3`): `~/.dsh/profiles/desktop/cordis.patch.yml` (`- id: mem0`).
- Verifikasi live kedua key: `search=200`, `cross_app=200`, `core=200`, `reflect=200`, `admin_keys=403`, `delete=403`, `other_user=403`; smoke test 5 tool MCP dengan scoped key lulus (`ALL_5_MCP_TOOLS_PASS`).
- Master key dipertahankan hanya untuk `D:\opensource\mem0-public\.env` dan `Mem0Monitor\config.json` (fungsi admin Access Keys/Audit/Review/Context/Forget).

### Bukti Backup & Restore Drill Terbaru (2026-12-24)

- Arsip penuh terbaru: `/data/backups/mem0/mem0-full-20261223-033133.tar.gz` (`18,292,124` bytes, `sha256=2a68978852f4c8729929f833c92880bbf6b28cc2951897c9ecaf0073da8750de`, `12` entri, `TAR_VERIFY_OK`) + offsite Supabase `mem0/mem0-full-20261223-033133.tar.gz.enc` (`18,292,144` bytes, `sha256=5c1d07084ef2c10e2cf9dbcb4d19ea09129e0849916c4f8b490121d726a9cfc8`, `offsite=ok`).
- Snapshot kode pra-deploy `/data/backups/mem0/pre-v12-20261224-001057`: `py_compile` 4 file lulus (`PRE_V12_PYCOMPILE_OK`).
- Uji non-destruktif `pg_dump -Fc` + `pg_restore -l` pada database `postgres` live: `25` entri `TABLE` terbaca bersih; `public.memories = 1020`, `mem0_ext`: `audit_log=19`, `context_entries=0`, `document_chunks=0`, `documents=0`, `forget_previews=1`, `memory_validity=0`, `profile_summaries=9`, `relations=3`, `review_queue=12`, `scoped_keys=5` (3 revoked + 2 aktif).
- Timer systemd `mem0-backup.timer` dan `mem0-prune-logs.timer` berstatus `active`.
- Tradeoff yang sengaja tidak ditambahkan: auto-merge dreaming, LLM reranker, edge graph berbasis LLM, re-embedding kontinu, WebSocket real-time, RBAC multi-tenant kompleks, dan penambahan view desktop di luar 6 view utama.
