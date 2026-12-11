# FreeAIBot

Multimodal AI assistant for WhatsApp (Cloud API & Baileys backup) and Telegram, powered by Next.js App Router, TypeScript, Tailwind CSS v4, Rust WebAssembly telemetry, and Supabase PostgreSQL.

## Architecture

- **Web & Control Plane (`src/app`, `src/components`)**: Next.js 16 App Router (`/` interactive showcase & 6-stage simulator, `/privacy`, `/dashboard` PIN + OTP protected switchboard).
- **Rust WebAssembly Engine (`rust/freeaibot-relay`)**: Zero-dependency `wasm32-unknown-unknown` core powering client-side 6-stage failover simulation, microsecond conversation filtering, and injection-safe CSV export.
- **API & Serverless Bridge (`src/app/api/*`, `src/api-handlers/*`)**: 11 Node.js Route Handlers bridging webhook ingestion, cron reminders, Supabase telemetry, InstaBox VPS control, and admin authentication.
- **Standalone Bot & Desktop Failover (`src/`, `tools/wa-standby-watchdog`)**: Multi-provider AI waterfall across 6 cloud pools + local Llama VPS (`Ternary-Bonsai-2`), Supabase pgvector/session persistence, and Windows Rust tray watchdog (`BaileysBackup.exe`).

## Development & Build

```bash
npm install
npm run build:wasm   # Compile rust/freeaibot-relay -> public/wasm/freeaibot_relay.wasm
npm run build:bot    # Compile standalone Baileys worker -> dist/
npm run dev          # Start Next.js development server
npm run typecheck    # Check both tsconfig.bot.json and tsconfig.json
npm test             # Run automated Node test suite
```

## Mode Pemeliharaan WhatsApp

Ketika WhatsApp Cloud API memblokir pengiriman (misalnya error `141006` karena **payment method** akun bisnis belum tertaut atau bermasalah), aktifkan mode pemeliharaan melalui environment variable:

- `WHATSAPP_MAINTENANCE_MODE=true` (default `false`): mengalihkan tombol CTA utama di landing page ke nomor WhatsApp cadangan (`WHATSAPP_BACKUP_NUMBER`) dan menampilkan banner status pemeliharaan sambil menjaga Telegram dan webhook tetap aktif.
- Kembalikan ke `WHATSAPP_MAINTENANCE_MODE=false` setelah billing/payment method di Meta WhatsApp Manager pulih. Panduan lengkap tersedia di [sql/CARA_MAINTENANCE_WHATSAPP.md](sql/CARA_MAINTENANCE_WHATSAPP.md).
