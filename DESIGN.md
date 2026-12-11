# DESIGN.md — Taktil Switchboard & Relay

## Design Read
Reading this as a three-surface system (`/` Conversational Showcase & Report Form, `/dashboard` Operate Switchboard Console, `/privacy` Read) for FreeAIBot users and its operator, in a **Taktil Switchboard & Relay** visual system (matte obsidian charcoal `#111315` default dark mode and warm limestone `#F4F4F2` optional light mode, signal vermilion `#F05D37`/`#A82E0E` + carrier WhatsApp/Telegram greens/blues), dial **ENERGY 3 / RHYTHM 3 / MOTION 2-3**.

## Bahasa Visual & Identitas
- **Motif Struktural**: Monogram geometris **F** dengan ekor gelembung obrolan + palang relai vermilion (`#F05D37`) dan node kanal balasan (`public/favicon.svg` & `RelayMark`), merepresentasikan asisten percakapan dua arah dengan relai AI aktif.
- **Anti-Slop Decisions**:
  - Tidak memakai gradien biru-ungu/cyan-ungu generik, halo neon di semua kartu, kartu bento seragam, eyebrow pill di atas H1, icon Sparkle/Orb/Robot, atau em-dash (`—`).
  - Pemisahan hirarki dicapai lewat perubahan nada permukaan (`--bg` -> `--surface` -> `--surface-sunken`), tipografi bertingkat, garis presisi 1px bertindak sebagai relai teknik, dan bayangan elevasi terarah hanya pada elemen mengambang (dialog/popover).
  - Maksimal 1-2 elemen memakai efek tembus pandang terkalibrasi (header kontrol mengambang di `/dashboard` dan modal autentikasi); seluruh panel konten bersifat solid matte agar kontras tinggi terjamin di tema Terang maupun Gelap.

## Tipografi (`next/font/google`)
- **Display (`--font-display`)**: `Bricolage Grotesque` (ekspresif dan kokoh untuk judul besar berkarakter tanpa masuk daftar default AI).
- **UI & Body (`--font-sans`)**: `Host Grotesk` (bersih, netral, terukur untuk kontrol konsol, formulir, dan teks panjang 65-75ch dengan `tabular-nums` untuk data numerik).
- **Data / Monospace (`--font-mono`)**: `Spline Sans Mono` (hanya untuk potongan identitas teknis nyata: suffix kunci API, ID model, metrik latensi ms/token; dilarang sebagai gaya judul atau label dekoratif).

## Palet & Kontras (Terverifikasi WCAG AA)
- **Light (`[data-theme="light"]`, default)**:
  - `--bg: #F4F4F2` (Warm Limestone Paper)
  - `--surface: #EAEAE6` (Warm Stone Surface)
  - `--surface-sunken: #DFE0DB` (Recessed Track)
  - `--ink: #141619` | `--ink-muted: #454C56` (>= 7.8:1 di atas `--bg` / `--surface`)
  - `--accent: #A82E0E` (Deep Kiln Vermilion; teks `#FFFFFF` di atasnya 6.86:1; aksen di atas `--surface` 5.69:1)
  - `--carrier-wa: #146C34` | `--carrier-tg: #0B6198` (eksklusif pada tombol kanal WhatsApp & Telegram)
- **Dark (`[data-theme="dark"]`)**:
  - `--bg: #111315` (Matte Charcoal Deck)
  - `--surface: #191C20` (Elevated Instrument Housing)
  - `--surface-sunken: #0C0D0F` (Recessed Track)
  - `--ink: #F2F2F0` | `--ink-muted: #B0B7C2` (>= 8.2:1 di atas `--surface`)
  - `--accent: #F05D37` (Signal Vermilion Dark; teks `#111315` di atas tombol aksen >= 5.6:1)
  - `--carrier-wa: #136C3A` (teks terang `#F2F2F0`, 5.75:1) | `--carrier-tg: #0E7490` (teks putih `#FFFFFF`, 5.36:1)
- **Status Semantik Data**:
  - Sehat (`ok`): `#0F6D41` (light) / `#34D399` (dark)
  - Waspada (`warn`): `#8F4E00` (light) / `#FBBF24` (dark)
  - Habis / Stop (`stop`): `#B41E30` (light) / `#FB7185` (dark)

## Koreografi Gerak (`transitions-dev` Tokens)
- Durasi terkalibrasi (`--duration-quick: 150ms`, `--duration-fast: 250ms`, `--duration-slow: 400ms`), easing `--ease-smooth-out: cubic-bezier(0.22, 1, 0.36, 1)`.
- Lenis smooth scroll aktif di landing page dengan lerp ringan `0.13`, kompensasi `deltaMode === 1`, dan nonaktif otomatis pada `prefers-reduced-motion: reduce`.
- Gerak memiliki fungsi terarah: pergeseran pil tab aktif (`layoutId`), animasi mekanis relai failover saat simulasi dijalankan, guncangan validasi (`error-state-shake`), dan centang sukses (`success-check`), tanpa loop pulsing tanpa tujuan.
