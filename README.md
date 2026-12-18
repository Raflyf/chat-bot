<p align="center">
  <img src="public/favicon.svg" alt="FreeAIBot" width="88" height="88">
</p>

<h1 align="center">FreeAIBot - Multimodal AI Assistant &amp; Switchboard Console</h1>

<p align="center">
  <strong>Production multimodal AI assistant for WhatsApp and Telegram with 6-tier cloud failover, Rust WebAssembly acceleration, and a fail-closed admin observability console.</strong><br>
  Live at <a href="https://free-chatbot-ai.vercel.app">free-chatbot-ai.vercel.app</a> · Admin Console at <a href="https://free-chatbot-ai.vercel.app/dashboard">/dashboard</a>
</p>

<p align="center">
  <a href="https://free-chatbot-ai.vercel.app"><img src="https://img.shields.io/badge/Vercel-Production%20Ready-111315?style=flat&logo=vercel&logoColor=F2F2F0" alt="Vercel Production"></a>
  <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/Next.js-16%20App%20Router-111315?style=flat&logo=nextdotjs&logoColor=F2F2F0" alt="Next.js 16"></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat&logo=typescript&logoColor=white" alt="TypeScript"></a>
  <a href="https://tailwindcss.com/"><img src="https://img.shields.io/badge/Tailwind%20CSS-v4-111315?style=flat&logo=tailwindcss&logoColor=38BDF8" alt="Tailwind CSS v4"></a>
  <a href="https://www.rust-lang.org/"><img src="https://img.shields.io/badge/Rust-WASM%20%2B%20Win32-F05D37?style=flat&logo=rust&logoColor=111315" alt="Rust WASM and Win32"></a>
  <a href="tests/"><img src="https://img.shields.io/badge/Tests-753%20Passing-136C3A?style=flat" alt="753 Tests Passing"></a>
  <a href="#license"><img src="https://img.shields.io/badge/License-MIT-454C56?style=flat" alt="MIT License"></a>
</p>

<p align="center">
  <a href="#overview">Overview</a> ·
  <a href="#features">Features</a> ·
  <a href="#architecture--failover">Architecture</a> ·
  <a href="#serverless-apis">Serverless APIs</a> ·
  <a href="#tech-stack">Tech Stack</a> ·
  <a href="#project-structure">Project Structure</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#environment-variables">Environment</a> ·
  <a href="#security--isolation">Security</a> ·
  <a href="#deploy-to-vercel">Vercel Deploy</a> ·
  <a href="#license">License</a>
</p>

---

## Overview

**FreeAIBot** is a full-stack conversational AI platform built by **Rafly Firmansyah** ([@Raflyf](https://github.com/Raflyf)). It unifies three delivery channels (WhatsApp Cloud API, WhatsApp Baileys VPS with automatic desktop failover, and Telegram Bot API) behind a single TypeScript orchestration engine, Supabase PostgreSQL persistence, and a Next.js 16 dark-mode control plane.

1. **Interactive Landing & Live Chat Playground (`/`):** Dark-first tactile interface with bilingual ID/EN support, kinetic typography, scroll-linked motion, live WhatsApp/Telegram chat simulator, curated 221-sticker deck, and direct bug reporting (`/api/laporan`).
2. **Multimodal Bot Core (`src/`):** Natural-language reminders (single, multi-day, recurring), personal notes, expense tracking, PDF/DOCX/image analysis, Whisper voice transcription, Edge TTS / Supertonic 3 / Gemini Ogg Opus voice replies, and 221 hand-labeled contextual stickers.
3. **Fail-Closed Admin Switchboard (`/dashboard`):** Protected by `scrypt` Master PIN authentication, atomic session tokens, and 6-digit Email OTP recovery via Resend. Includes live KPI telemetry, InstaBox Baileys VPS controls, API key pool monitors, MRU model matrix, Rust WASM 6-tier failover simulator, and conversation history search/export (CSV & JSONL).
4. **Rust Acceleration (`rust/` & `tools/`):** Browser-side WebAssembly (`public/wasm/freeaibot_relay.wasm`) for microsecond failover simulation, dataset indexing, and formula-injection-safe CSV generation, paired with a native Rust Win32 tray watchdog (`BaileysBackup.exe`) for automatic laptop failover.

---

## Features

### Conversational & Multimodal Capabilities
- **Voice Notes & Audio Replies:** Transcribes incoming `.ogg`/`.m4a` voice messages via Whisper and responds with text or synthesized Ogg/Opus voice notes (Supertonic 3 local TTS, Gemini TTS, or Edge TTS).
- **Document & Vision Intelligence:** Extracts text from multi-page `.pdf` and `.docx` uploads and analyzes screenshots or photos with persistent follow-up memory across turns.
- **Natural Reminders, Notes & Cashflow:** Understands Indonesian and English natural phrasing for schedules, recurring alarms, tasks, and daily income/expense ledgers with strict per-user and per-group database isolation (`messages` vs `group_messages`).
- **221 Contextual Stickers:** Hand-curated WebP sticker manifest with semantic matching and turn-cooldown guards so reactions stay natural.

### Web UI & Admin Switchboard
- **Interactive Motion System:** Powered by `motion/react` v12 and `Lenis` smooth inertial scrolling with kinetic headlines, scroll-linked parallax, spring tab indicators, magnetic CTAs, and `prefers-reduced-motion` compliance.
- **Zero-Flicker Realtime Telemetry:** 15-second background polling pauses automatically when `document.hidden` is true and diffs payloads before updating DOM state to prevent skeleton flashes or scroll resets.
- **InstaBox Baileys VPS Control Deck:** Live status checks, remote resume, auto-resume toggle, and anti-idle keepalive leases for the primary Baileys VPS and Windows standby failover app.
- **Rust WASM Dataset Explorer:** Instant client-side search, platform/scope/model filtering, slide-over conversation detail drawer, formula-safe CSV export (UTF-8 BOM), and full JSONL export.
- **Mem0 Memories Console (`Memori Mem0` tab):** Full dashboard-embedded Mem0 management via `/api/mem0` with the same design system: server/entity/activity overview, semantic search plus scope filters (user/agent/run), sort and pagination, detail drawer with metadata and history, add/edit modal (`infer=false` default, scope required), single and bulk delete (max 50, concurrency 5), and direct-to-bridge fallback when the InstaBox public URL is temporarily unpublished. Secrets stay server-side (`MEM0_SERVER_API_KEY`). Lihat [docs/MEM0_VPS.md](docs/MEM0_VPS.md) untuk arsitektur, backup, dan integrasi plugin agent. Ekstraksi LLM/embedding Mem0 VPS dilindungi fallback multi-key dan multi-model lewat proxy internal (`llm_proxy`). Backup harian disimpan lokal di VPS dan diunggah terenkripsi ke Supabase Storage (bucket privat `backups` prefix `mem0/`). Dashboard official di port 3000 diproteksi akses `private` InstaBox (link ber-token tersimpan lokal di `Mem0 Dashboard.url`), sedangkan kegagalan backup/drill dikirim sebagai alert Telegram dan backup diverifikasi otomatis lewat restore drill mingguan.

---

## Architecture & Failover

Incoming messages pass through a staggered multi-tier relay with persistent provider cooldown tracking in Supabase:

| Tier | Provider | Role |
| :---: | :--- | :--- |
| **1** | OpenCode (`deepseek` / `nemotron` / `qwen` free) | Primary high-speed cloud race participant |
| **2** | Cloudflare Workers AI (`@cf/qwen/*`, `@cf/google/*`) | Parallel low-latency race with daily neuron tracking |
| **3** | Groq (`qwen` / `llama` / Whisper STT) | Fast text failover and primary audio transcription |
| **4** | DreamPrompting | Secondary OpenAI-compatible overflow pool |
| **5** | OpenRouter (`:free` vision & reasoning models) | Multimodal vision and long-context fallback |
| **6** | Google Gemini (`gemini-2.5-flash` / TTS) | Final cloud fallback and multimodal/TTS backup |

---

## Serverless APIs

All 12 serverless endpoints run under Next.js App Router (`src/app/api/**/route.ts`) bridged to `src/api-handlers/*`, staying within the 12-function Vercel Hobby limit:

| Endpoint | Methods | Auth | Purpose |
| :--- | :---: | :---: | :--- |
| `/api/webhook` | `POST` | Telegram Secret | Telegram Bot webhook receiver |
| `/api/whatsapp` | `GET`, `POST` | Meta HMAC-SHA256 | WhatsApp Cloud API verification and webhook |
| `/api/health` | `GET` | Public | Liveness probe and WhatsApp maintenance status |
| `/api/laporan` | `POST` | Public (Rate-limited) | Landing page issue report with optional compressed image |
| `/api/admin-otp` | `GET`, `POST` | Public / Session | Master PIN verification, session check, logout, Email OTP reset |
| `/api/stats` | `GET` | Admin Session | KPI metrics, API key pools, upstream quotas, MRU model matrix |
| `/api/dataset` | `GET` | Admin Session | Private & group conversation history (`json`, `csv`, `jsonl`) |
| `/api/baileys-backup` | `GET`, `POST` | Admin Session | InstaBox Baileys VPS telemetry, resume, auto-resume, keepalive |
| `/api/mem0` | `GET`, `POST` | Admin Session | Mem0 VPS overview, list/semantic search, add, update, delete, bulk delete (`delete_many`) |
| `/api/cron/reminders` | `GET`, `POST` | Cron Bearer | Dispatch due reminders across WhatsApp and Telegram |
| `/api/cron/backup` | `GET`, `POST` | Cron Bearer | Scheduled database/session backup routine |
| `/api/cron/arsip` | `GET`, `POST` | Cron Bearer | Archive aged conversation rows |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend & Control Plane** | Next.js 16 (App Router), React 19, TypeScript (Strict), Tailwind CSS v4, Motion v12, Lenis |
| **Backend & Bot Runtime** | Node.js 22+, `@whiskeysockets/baileys`, `node-telegram-bot-api`, `pdf-parse`, `mammoth`, `sharp`, `@audio/encode-opus` |
| **Systems & Acceleration** | Rust WebAssembly (`wasm32-unknown-unknown`, `52 KB` binary), Rust Win32 Tray Watchdog (`windows` crate + WiX v5 MSI) |
| **Database & Storage** | Supabase PostgreSQL (RLS-hardened tables, dedicated `group_*` isolation, atomic RPCs) |
| **Testing & CI** | Node `tsx --test` (`758` automated tests), `cargo test` (`28` Rust tests), GitHub Actions |

---

## Project Structure

```text
chat-bot-rebuild/
├── .github/workflows/          # CI test suite, scheduled reminders, Windows MSI release pipeline
├── public/
│   ├── favicon.svg             # Brand mark
│   ├── js/theme-init.js        # Pre-hydration dark-default theme initializer
│   ├── stickers/               # 221 curated WebP stickers
│   └── wasm/                   # Compiled Rust WebAssembly binary (freeaibot_relay.wasm)
├── rust/freeaibot-relay/       # Rust WASM crate (failover simulator, dataset indexer, safe CSV)
├── scripts/                    # Codebase map generator, WASM sync, Telegram setup, Local TTS server
├── sql/                        # Supabase PostgreSQL schema & versioned migrations (v08 - v35)
├── src/
│   ├── api-handlers/           # 12 serverless handlers (webhooks, cron, stats, dataset, VPS, Mem0 control)
│   ├── app/                    # Next.js App Router pages (/, /dashboard, /privacy) & /api/* routes
│   ├── components/             # Landing, Dashboard, Icons, and MotionPrimitives components
│   ├── games/                  # Interactive mini-game engine
│   ├── lib/                    # Theme, i18n, WASM client wrapper, Vercel bridge, bot catalog
│   └── *.ts                    # Core bot brain, AI provider router, reminders, memory, Baileys sync
├── tests/                      # 758 automated tests (.test.mjs legacy + .test.ts web/WASM)
├── tools/wa-standby-watchdog/  # Native Rust Win32 desktop failover tray app + WiX v5 MSI installer
├── next.config.ts              # Next.js config, CSP/security headers, server external packages
├── tsconfig.json               # Next.js App Router TypeScript config
├── tsconfig.bot.json           # Standalone bot & Baileys compiler config (dist/)
└── vercel.json                 # Vercel Next.js framework preset
```

---

## Quick Start

**Prerequisites:** [Node.js 22.x](https://nodejs.org/) and npm. Rust (`cargo` + `wasm32-unknown-unknown` target) is optional and only required if recompiling `rust/freeaibot-relay` or `tools/wa-standby-watchdog`.

```bash
# 1. Clone the repository
git clone https://github.com/Raflyf/chat-bot.git
cd chat-bot

# 2. Install dependencies
npm install

# 3. Configure local environment variables
cp .env.example .env.local
# Populate Supabase, WhatsApp/Telegram, Resend, and AI provider keys

# 4. Run Next.js development server
npm run dev
```

The web app runs at `http://localhost:3000`.

### Verification & Build Commands

```bash
npm run typecheck     # Strict TypeScript checks (bot + Next.js App Router)
npm run build         # Compile bot (dist/) and Next.js production bundle (.next/)
npm test              # Run all 758 automated tests (bot, security, API, Rust WASM)
npm run build:wasm    # Optional: rebuild Rust WASM binary into public/wasm/
npm run whatsapp      # Run local WhatsApp Baileys worker via tsx
npm run map:codebase  # Regenerate CODEBASE_MAP.md and docs/codebase-index.json
```

---

## Environment Variables

Configure secrets in `.env.local` locally and in **Vercel Project Settings > Environment Variables** for production. See [.env.example](.env.example) for the complete template.

| Group | Key Variables | Purpose |
| :--- | :--- | :--- |
| **Database** | `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | Primary PostgreSQL storage, auth config, reminders, and session sync |
| **Channels** | `TELEGRAM_BOT_TOKEN`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_APP_SECRET` | Telegram Bot API and Meta WhatsApp Cloud API webhooks |
| **Admin Auth** | `ADMIN_MASTER_PIN`, `ADMIN_RESET_EMAIL`, `RESEND_API_KEY`, `RESEND_FROM` | Fail-closed `/dashboard` PIN verification and Email OTP reset |
| **AI Providers** | `OPENCODE_KEYS`, `CLOUDFLARE_KEYS`, `GROQ_KEYS`, `DREAMPROMPTING_KEYS`, `OPENROUTER_KEYS`, `GEMINI_KEYS` | Multi-key 6-tier failover pools |
| **VPS & Standby** | `INSTABOX_API_KEY`, `INSTABOX_MACHINE_ID`, `LOCAL_TTS_URL` | InstaBox Baileys VPS remote control and Supertonic 3 TTS |
| **Mem0 VPS** | `MEM0_VPS_URL`, `MEM0_SERVER_API_KEY`, `MEM0_INSTABOX_API_KEY`, `MEM0_INSTABOX_MACHINE_NAME`, `MEM0_INSTABOX_MACHINE_ID`, `MEM0_BRIDGE_PYTHON`, `MEM0_BRIDGE_PATH` | Mem0 OSS server, server-side admin API proxy, and InstaBox exec bridge fallback |
| **Automation** | `CRON_SECRET` | Bearer authentication for `/api/cron/*` endpoints |

---

## Security & Isolation

- **Fail-Closed Control Plane:** Protected endpoints (`/api/stats`, `/api/dataset`, `/api/baileys-backup`, `/api/mem0`) reject missing or expired admin tokens with `401` and never degrade to public access.
- **Mem0 Server-Side Secrets:** The dashboard only talks to `/api/mem0`; `MEM0_SERVER_API_KEY` and `MEM0_INSTABOX_API_KEY` never reach the browser. Upstream Mem0 `401`/`403` responses are mapped to `502` so they cannot terminate the admin session, mutations are rate-limited, bulk delete is capped at 50 IDs with concurrency 5, and all input is validated server-side.
- **Webhook Verification:** WhatsApp Cloud webhooks verify `X-Hub-Signature-256` HMAC-SHA256 signatures; Telegram webhooks validate `X-Telegram-Bot-Api-Secret-Token`.
- **Database Isolation:** Group chats write to dedicated `group_*` tables (`migrate_v35_group_database.sql`) separated from private user memory, reminders, and notes.
- **Hardened HTTP Headers:** Configured in [next.config.ts](next.config.ts) with `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Cache-Control: no-store` on `/api/*`.
- **Safe Exports:** Both server-side and Rust WASM CSV exporters neutralize spreadsheet formula-injection prefixes (`=`, `+`, `-`, `@`, tab, CR) and prepend UTF-8 BOM.

---

## Deploy to Vercel

1. Connect `Raflyf/chat-bot` to Vercel with Production Branch set to `main`.
2. Vercel auto-detects the **Next.js** preset via `vercel.json` (`npm run build`, Node.js `22.x`).
3. Add all required server environment variables in **Project Settings > Environment Variables**.
4. Configure external cron triggers (GitHub Actions `.github/workflows/reminders.yml` or cron-job.org) with `Authorization: Bearer <CRON_SECRET>` pointing to `/api/cron/reminders`.

### Mode Pemeliharaan WhatsApp

When Meta WhatsApp Cloud API pauses outbound delivery (for example error `141006` due to a missing payment method), set `WHATSAPP_MAINTENANCE_MODE=true` in Vercel so the landing page automatically routes visitors to the backup WhatsApp number and Telegram. See [sql/CARA_MAINTENANCE_WHATSAPP.md](sql/CARA_MAINTENANCE_WHATSAPP.md) for recovery steps.

---

## License

This project is licensed under the [MIT License](LICENSE).

Copyright (c) 2026 **Rafly Firmansyah**. All rights reserved.
