# PRODUCT.md — FreeAIBot

## Ringkasan Produk
FreeAIBot adalah asisten AI multimodal untuk Telegram (`@chatkita_bot`) dan WhatsApp (`+62 838-7464-0066` Cloud API serta Baileys VPS & failover Windows `BaileysBackup.exe`) berbasis TypeScript, Next.js App Router, Node.js, Tailwind CSS v4, Rust, dan Supabase PostgreSQL.

## Kebenaran Sistem & Kontrak Asli
- **6 Tier Provider Failover** (disinkronkan langsung dari `src/env.ts` & `src/providers.ts`): OpenCode -> Cloudflare -> Groq -> DreamPrompting -> OpenRouter -> Gemini.
- **Kanal Pesan & Media**: Transkripsi Voice Note (`Whisper` + balasan suara `Ogg/Opus` acapella/obrolan), analisis PDF/DOCX/gambar/221 stiker kontekstual (`public/stickers/stk_001.webp` s.d. `stk_221.webp`), pencarian web real-time, memori persisten Supabase (`messages`, `summaries`, `corrections`, `user_profiles`), pengingat cerdas satu kali/berulang/multi-hari, pencatatan keuangan/tugas/catatan, serta mode grup terisolasi (`/mention`, `/nimbrung`, `/diam`).
- **Permukaan Web**:
  - `/` (`Landing`): Antarmuka dark-mode ringkas untuk pengguna chat yang berisi ajakan chat WhatsApp/Telegram, pratinjau percakapan interaktif multi-kanal (`ChatPreview`), ringkasan kapabilitas & galeri stiker/pintasan cepat (`CapabilityShowcase`), status pemeliharaan WhatsApp (`/api/health`), dan formulir laporan terisolasi (`/api/laporan`).
  - `/dashboard` (`Admin Console`): Gerbang Master PIN + reset OTP email (`/api/admin-otp`), pemantau kuota API pool & binding metric (`/api/stats`), kontrol live VPS `Baileys Backup` (`/api/baileys-backup`), konsol `Memori Mem0` lengkap dengan pencarian semantik, filter scope, tambah/ubah/hapus, detail metadata, dan aktivitas server Mem0 OSS VPS (`/api/mem0`), simulator relai 6-tingkat Rust WebAssembly, serta eksplorasi/ekspor riwayat percakapan CSV/JSONL dengan percepatan indeks Rust WebAssembly (`/api/dataset`).
  - `/privacy` (`Privacy Policy`): Penjelasan jujur pemrosesan dan retensi data.

## Batasan Mutlak
- Zero fabricated metrics, fake testimonials, atau placeholder palsu (R-17, R-18, R-36, R-38).
- Seluruh 12 endpoint `/api/*` menjaga kontrak identik dengan backend asli; formulir `/api/laporan` terisolasi penuh dari memori bot (`messages`, `summaries`, `corrections`).
- Mode bahasa: Indonesia (`id`) dan Inggris (`en`) lengkap untuk seluruh teks statis maupun dinamis, plus tema Terang dan Gelap yang keduanya memenuhi kontras WCAG AA (`>= 4.5:1` teks normal, `>= 3:1` teks besar dan kontrol).
