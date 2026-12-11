'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type Lang = 'id' | 'en';

export const DICTIONARY: Record<Lang, Record<string, string>> = {
  id: {
    'nav.brandSub': 'Asisten AI Multimodal',
    'nav.status': 'Online 24/7',
    'nav.maint': 'Telegram Online · WhatsApp Maintenance',
    'nav.themeLight': 'Terang',
    'nav.themeDark': 'Gelap',
    'nav.langSwitch': 'Ganti ke English',
    'nav.console': 'Konsol',
    'hero.title': 'Satu Asisten Di Chat',
    'hero.sub': 'Ngobrol langsung di WhatsApp atau Telegram. Kirim teks, pesan suara, dokumen PDF atau Word, foto, hingga atur jadwal pengingat dalam satu obrolan alami.',
    'hero.cta.wa': 'Mulai Chat di WhatsApp',
    'hero.cta.waBackup': 'Mulai Chat di WhatsApp (Cadangan)',
    'hero.cta.tele': 'Mulai Chat di Telegram',
    'chat.title': 'Simulasi Obrolan Langsung',
    'chat.sub': 'Pilih contoh pesan di bawah untuk melihat bagaimana bot merespons secara alami.',
    'cap.heading': 'Ringkas, Luwes, Tanpa Template',
    'cap.sub': 'Semua fitur produktivitas dan media berjalan langsung dari percakapan biasa.',
    'hero.relayTitle': 'Simulator Relai 6-Tingkat',
    'hero.relayEngine': 'Mesin Rust WASM',
    'hero.relayLatency': 'Latensi Simulasi',
    'hero.relayMode': 'Pola Rute',
    'hero.relayWinner': 'Pemenang Jalur',
    'hero.relayNote': 'Parameter simulasi memakai anggaran asli kode produksi: stagger 400 ms, koneksi 3.000 ms, token pertama 4.000 ms.',
    'scenario.text_normal': 'Lalu Lintas Normal',
    'scenario.tier1_429_cooldown': 'Tier 1 Limit (429)',
    'scenario.vision_image': 'Kirim Foto / Stiker',
    'scenario.pdf_document': 'Kirim PDF Panjang',
    'scenario.voice_note_whisper': 'Voice Note Whisper',
    'scenario.local_primary_on': 'VPS AI Lokal Utama',
    'multimodal.heading': 'Alur Di Balik Chat',
    'multimodal.sub': 'Pilih jalur masukan untuk melihat alur pemrosesan asli serta contoh respon tanpa template.',
    'sticker.heading': '221 Stiker Kontekstual',
    'sticker.sub': 'Setiap stiker dilabeli manual berdasarkan teks gambarnya dan dijaga cooldown minimal 5 giliran agar tidak membanjiri obrolan.',
    'commands.heading': 'Perintah Garis Miring',
    'commands.filterAll': 'Semua',
    'commands.filterObrolan': 'Obrolan',
    'commands.filterProduktivitas': 'Produktivitas',
    'commands.filterKeuangan': 'Keuangan',
    'commands.filterGrup': 'Grup',
    'commands.searchPh': 'Cari perintah (/remind, /uang, /nimbrung...)',
    'lapor.heading': 'Laporkan Jawaban Janggal',
    'lapor.subheading': 'Bot menjawab tidak nyambung atau salah menangkap instruksi? Tempel percakapan dan lampirkan tangkapan layar di sini. Laporan terisolasi penuh dan tidak mencemari memori bot.',
    'lapor.label': 'Ceritakan masalahnya',
    'lapor.placeholder': 'Tempel percakapan yang salah atau jelaskan kejadiannya...',
    'lapor.labelFile': 'Lampirkan tangkapan layar (opsional, maks 2 MB)',
    'lapor.chooseFile': 'Pilih gambar',
    'lapor.hintFile': 'PNG, JPG, WEBP, atau GIF. Gambar dikompres otomatis di browser sebelum diunggah.',
    'lapor.hapusFile': 'Hapus gambar',
    'lapor.kirim': 'Kirim Laporan',
    'lapor.sending': 'Mengirim laporan...',
    'lapor.note': 'Tidak perlu mengisi nomor WhatsApp. Laporan diteruskan ke pengelola lewat jalur terpisah.',
    'footer.suite': 'FreeAIBot Production Suite · Next.js App Router & Rust WASM · Supabase Engine',
    'footer.ver': 'Versi',
    'footer.privacy': 'Kebijakan Privasi',
    'footer.console': 'Konsol Admin',
    'footer.home': 'Beranda',

    // Dashboard Auth & Header
    'dash.brand': 'Konsol FreeAIBot',
    'dash.backHome': 'Beranda',
    'dash.statusActive': 'Sistem aktif',
    'dash.auto': 'Otomatis 15 dtk',
    'dash.autoOff': 'Otomatis mati',
    'dash.refresh': 'Segarkan',
    'dash.logout': 'Kunci keluar',
    'dash.title': 'Switchboard Pemantauan & Kontrol',
    'dash.desc': 'Kuota pool API key, failover VPS Baileys & Local AI, model aktif, serta riwayat percakapan langsung dari database.',
    'dash.syncLabel': 'Sinkron terakhir',
    'dash.auth.title': 'Gerbang keamanan admin',
    'dash.auth.sub': 'Masukkan Master PIN untuk membuka konsol pemantauan.',
    'dash.auth.pinPh': 'Masukkan PIN (4-8 digit)',
    'dash.auth.submit': 'Buka konsol',
    'dash.auth.verifying': 'Memverifikasi PIN...',
    'dash.auth.forgot': 'Lupa PIN, reset lewat email',
    'dash.auth.backPin': 'Kembali ke PIN',
    'dash.auth.resetTitle': 'Reset Master PIN',
    'dash.auth.resetSent': 'Kode verifikasi dikirim ke email admin:',
    'dash.auth.resetStep1': 'Sistem mengirim kode 6 digit ke email admin. Kode berlaku 10 menit.',
    'dash.auth.sendCode': 'Kirim kode ke email',
    'dash.auth.cancelReset': 'Batal, kembali ke login',
    'dash.auth.otpLabel': 'Kode OTP (6 digit)',
    'dash.auth.newPinLabel': 'Master PIN baru (4-8 digit)',
    'dash.auth.confirmPinLabel': 'Ulangi PIN baru',
    'dash.auth.savePin': 'Simpan PIN baru',
    'dash.auth.resendOtp': 'Kirim ulang OTP',
    'dash.auth.attempts': 'Sisa percobaan',

    // Dashboard Filters & KPI
    'dash.filter.range': 'Rentang waktu',
    'dash.filter.platform': 'Platform',
    'dash.filter.all': 'Semua',
    'dash.range.today': 'Hari ini',
    'dash.range.7d': '7 hari',
    'dash.range.14d': '14 hari',
    'dash.range.30d': '30 hari',
    'dash.kpi.msgs': 'Pesan',
    'dash.kpi.total': 'Total pesan sepanjang waktu',
    'dash.kpi.totalSub': 'Tersimpan di Supabase PostgreSQL',
    'dash.kpi.calls': 'Panggilan & Token API',
    'dash.kpi.keysMonitored': 'kunci terpantau',
    'dash.kpi.topModel': 'Model terpopuler',
    'dash.kpi.topModelSub': 'Distribusi beban otomatis',

    // Tabs / Sections
    'dash.tab.overview': 'Ringkasan & VPS',
    'dash.tab.providers': 'Pool Kunci & Upstream',
    'dash.tab.models': 'Matriks Model & Media',
    'dash.tab.history': 'Riwayat Percakapan',

    // VPS 1 & VPS 2
    'dash.bb.title': 'Baileys Backup & VPS Utama (VPS 1)',
    'dash.bb.subtitle': 'Pemantau failover, sinkronisasi telemetri Windows, Auto-Ping, dan aktivasi VPS InstaBox.',
    'dash.bb.cardVps': 'VPS UTAMA',
    'dash.bb.cardBot': 'BOT WA LOKAL',
    'dash.bb.cardMem': 'MEMORI PRIVAT',
    'dash.bb.cardUptime': 'UPTIME & RIWAYAT',
    'dash.bb.autoResumeLabel': 'Mode Resume VPS Utama',
    'dash.bb.keepaliveLabel': 'Auto-Ping VPS (anti idle-pause)',
    'dash.bb.desktopLabel': 'Aplikasi Desktop & Installer',
    'dash.bb.downloadMsi': 'Setup Windows (.msi)',
    'dash.bb.btnPing': 'Ping VPS Sekarang',
    'dash.bb.btnResume': 'Resume / Aktifkan VPS',
    'dash.bb.btnCheck': 'Cek Status VPS Sekarang',
    'dash.bb.activityTitle': 'AKTIVITAS TERAKHIR',

    'dash.ai2.title': 'Local AI VPS (VPS 2) & Routing Model',
    'dash.ai2.subtitle': 'Kontrol VPS kedua untuk model lokal Ternary-Bonsai-2, Auto-Ping, Auto-Resume, dan prioritas rute.',
    'dash.ai2.cardVps': 'VPS AI (VPS 2)',
    'dash.ai2.cardServer': 'SERVER AI (LLAMA)',
    'dash.ai2.cardRouting': 'PRIORITAS MODEL LOKAL',
    'dash.ai2.cardCtx': 'KONTEKS & RIWAYAT',
    'dash.ai2.primaryLabel': 'Model Lokal sebagai Model Utama',
    'dash.ai2.autoResumeLabel': 'Mode Resume VPS 2',
    'dash.ai2.keepaliveLabel': 'Auto-Ping VPS 2 (anti idle-pause)',
    'dash.ai2.btnPing': 'Ping VPS 2 Sekarang',
    'dash.ai2.btnResume': 'Resume / Aktifkan VPS 2',
    'dash.ai2.btnCheck': 'Cek Status VPS 2 Sekarang',
    'dash.ai2.fetchErr': 'Gagal memuat status VPS 2.',

    // Pool, Upstream, WebSearch, Matrix, Dataset
    'dash.pool.title': 'Pemakaian Pool API Key',
    'dash.pool.allStatus': 'Semua status',
    'dash.pool.healthy': 'Sehat (< 80%)',
    'dash.pool.warning': 'Waspada (>= 80%)',
    'dash.pool.capped': 'Limit habis',
    'dash.upstream.title': 'Sisa Kuota & Token Upstream',
    'dash.upstream.totalCap': 'Panggilan periode',
    'dash.upstream.usedToday': 'Token terpakai',
    'dash.upstream.remaining': 'Kesehatan kuota',
    'dash.upstream.keysConnected': 'Kunci & pool aktif',
    'dash.upstream.waSessions': 'Sesi WhatsApp Cloud',
    'dash.matrix.title': 'Matriks Model AI & Inferensi',
    'dash.media.title': 'Distribusi Tipe Media Diproses',
    'dash.dataset.title': 'Riwayat Percakapan & Ekspor',
    'dash.dataset.desc': 'Dipercepat pengindeksan & ekspor CSV aman di browser lewat modul Rust WebAssembly.',
    'dash.dataset.searchPh': 'Cari pertanyaan, jawaban, nomor WA, ID Telegram, atau model...',
    'dash.dataset.downloadCsv': 'Unduh CSV (WASM)',
    'dash.dataset.downloadJsonl': 'Unduh JSONL',
    'dash.dataset.empty': 'Tidak ada percakapan yang cocok dengan filter ini.',
  },
  en: {
    'nav.brandSub': 'Multimodal AI Assistant',
    'nav.status': 'Online 24/7',
    'nav.maint': 'Telegram Online · WhatsApp Maintenance',
    'nav.themeLight': 'Light',
    'nav.themeDark': 'Dark',
    'nav.langSwitch': 'Ganti ke Indonesia',
    'nav.console': 'Console',
    'hero.title': 'One Assistant In Chat',
    'hero.sub': 'Chat naturally on WhatsApp or Telegram. Send text, voice notes, PDF or Word files, photos, and set smart reminders inside one conversation.',
    'hero.cta.wa': 'Start Chat on WhatsApp',
    'hero.cta.waBackup': 'Start Chat on WhatsApp (Backup)',
    'hero.cta.tele': 'Start Chat on Telegram',
    'chat.title': 'Live Conversation Preview',
    'chat.sub': 'Pick a sample prompt below to preview natural multimodal replies.',
    'cap.heading': 'Natural, Multimodal, No Templates',
    'cap.sub': 'Every media handler and productivity tool works through everyday conversation.',
    'hero.relayTitle': '6-Stage Relay Simulator',
    'hero.relayEngine': 'Rust WASM Core',
    'hero.relayLatency': 'Simulated Latency',
    'hero.relayMode': 'Routing Mode',
    'hero.relayWinner': 'Resolved Node',
    'hero.relayNote': 'Parameters reflect live production budgets: 400 ms race stagger, 3,000 ms connect timeout, 4,000 ms first-token cap.',
    'scenario.text_normal': 'Normal Traffic',
    'scenario.tier1_429_cooldown': 'Tier 1 Rate Limit (429)',
    'scenario.vision_image': 'Photo & Sticker',
    'scenario.pdf_document': 'Long PDF Inspection',
    'scenario.voice_note_whisper': 'Whisper Voice Note',
    'scenario.local_primary_on': 'Local AI VPS Primary',
    'multimodal.heading': 'Inside Every Reply',
    'multimodal.sub': 'Pick an input channel to inspect the real routing stages and un-templated reply behavior.',
    'sticker.heading': '221 Contextual Stickers',
    'sticker.sub': 'Manually labeled by on-image text first and protected by a 5-turn anti-spam cooldown.',
    'commands.heading': 'Slash Commands',
    'commands.filterAll': 'All',
    'commands.filterObrolan': 'Chat',
    'commands.filterProduktivitas': 'Productivity',
    'commands.filterKeuangan': 'Finance',
    'commands.filterGrup': 'Groups',
    'commands.searchPh': 'Filter commands (/remind, /uang, /nimbrung...)',
    'lapor.heading': 'Report Odd Replies',
    'lapor.subheading': 'Bot gave an off-topic answer or misunderstood your prompt? Paste the conversation and attach an optional screenshot here. Reports stay isolated from bot memory.',
    'lapor.label': 'Describe the issue',
    'lapor.placeholder': 'Paste the conversation snippet or describe what happened...',
    'lapor.labelFile': 'Attach screenshot (optional, max 2 MB)',
    'lapor.chooseFile': 'Choose image',
    'lapor.hintFile': 'PNG, JPG, WEBP, or GIF. Large images are compressed client-side before upload.',
    'lapor.hapusFile': 'Remove image',
    'lapor.kirim': 'Send Report',
    'lapor.sending': 'Sending report...',
    'lapor.note': 'No phone number required. Reports go straight to the maintainer.',
    'footer.suite': 'FreeAIBot Production Suite · Next.js App Router & Rust WASM · Supabase Engine',
    'footer.ver': 'Version',
    'footer.privacy': 'Privacy Policy',
    'footer.console': 'Admin Console',
    'footer.home': 'Home',

    'dash.brand': 'FreeAIBot Console',
    'dash.backHome': 'Home',
    'dash.statusActive': 'System active',
    'dash.auto': 'Auto 15s',
    'dash.autoOff': 'Auto paused',
    'dash.refresh': 'Refresh',
    'dash.logout': 'Lock out',
    'dash.title': 'Monitoring & Failover Switchboard',
    'dash.desc': 'Live API key pool quotas, Baileys & Local AI VPS control, active models, and conversation history synced from Supabase.',
    'dash.syncLabel': 'Last sync',
    'dash.auth.title': 'Admin security gate',
    'dash.auth.sub': 'Enter the Master PIN to unlock the monitoring console.',
    'dash.auth.pinPh': 'Enter PIN (4-8 digits)',
    'dash.auth.submit': 'Unlock console',
    'dash.auth.verifying': 'Verifying PIN...',
    'dash.auth.forgot': 'Forgot PIN, reset via email',
    'dash.auth.backPin': 'Back to PIN',
    'dash.auth.resetTitle': 'Reset Master PIN',
    'dash.auth.resetSent': 'Verification code goes to admin email:',
    'dash.auth.resetStep1': 'Sends a 6-digit OTP code to the admin email. Valid for 10 minutes.',
    'dash.auth.sendCode': 'Send code to email',
    'dash.auth.cancelReset': 'Cancel, back to login',
    'dash.auth.otpLabel': 'OTP code (6 digits)',
    'dash.auth.newPinLabel': 'New Master PIN (4-8 digits)',
    'dash.auth.confirmPinLabel': 'Confirm new PIN',
    'dash.auth.savePin': 'Save new PIN',
    'dash.auth.resendOtp': 'Resend OTP',
    'dash.auth.attempts': 'Remaining attempts',

    'dash.filter.range': 'Time range',
    'dash.filter.platform': 'Platform',
    'dash.filter.all': 'All',
    'dash.range.today': 'Today',
    'dash.range.7d': '7 days',
    'dash.range.14d': '14 days',
    'dash.range.30d': '30 days',
    'dash.kpi.msgs': 'Messages',
    'dash.kpi.total': 'Total messages all time',
    'dash.kpi.totalSub': 'Stored in Supabase PostgreSQL',
    'dash.kpi.calls': 'API Calls & Tokens',
    'dash.kpi.keysMonitored': 'keys monitored',
    'dash.kpi.topModel': 'Top model',
    'dash.kpi.topModelSub': 'Automated load balancing',

    'dash.tab.overview': 'Overview & VPS',
    'dash.tab.providers': 'Key Pools & Upstream',
    'dash.tab.models': 'Model Matrix & Media',
    'dash.tab.history': 'Conversation History',

    'dash.bb.title': 'Baileys Backup & Primary VPS (VPS 1)',
    'dash.bb.subtitle': 'Failover monitor, Windows telemetry sync, Auto-Ping, and remote InstaBox VPS recovery.',
    'dash.bb.cardVps': 'PRIMARY VPS',
    'dash.bb.cardBot': 'LOCAL WA BOT',
    'dash.bb.cardMem': 'PRIVATE MEMORY',
    'dash.bb.cardUptime': 'UPTIME & HISTORY',
    'dash.bb.autoResumeLabel': 'Primary VPS Auto-Resume',
    'dash.bb.keepaliveLabel': 'VPS Auto-Ping (anti idle-pause)',
    'dash.bb.desktopLabel': 'Desktop App & Installer',
    'dash.bb.downloadMsi': 'Windows Setup (.msi)',
    'dash.bb.btnPing': 'Ping VPS Now',
    'dash.bb.btnResume': 'Resume / Start VPS',
    'dash.bb.btnCheck': 'Check VPS Status Now',
    'dash.bb.activityTitle': 'RECENT ACTIVITY',

    'dash.ai2.title': 'Local AI VPS (VPS 2) & Model Routing',
    'dash.ai2.subtitle': 'Controls dedicated InstaBox VPS for local Ternary-Bonsai-2 model, Auto-Ping, Auto-Resume, and Primary routing.',
    'dash.ai2.cardVps': 'AI VPS (VPS 2)',
    'dash.ai2.cardServer': 'AI SERVER (LLAMA)',
    'dash.ai2.cardRouting': 'LOCAL MODEL PRIORITY',
    'dash.ai2.cardCtx': 'CONTEXT & HISTORY',
    'dash.ai2.primaryLabel': 'Use Local Model as Primary',
    'dash.ai2.autoResumeLabel': 'VPS 2 Auto-Resume',
    'dash.ai2.keepaliveLabel': 'VPS 2 Auto-Ping (anti idle-pause)',
    'dash.ai2.btnPing': 'Ping VPS 2 Now',
    'dash.ai2.btnResume': 'Resume / Start VPS 2',
    'dash.ai2.btnCheck': 'Check VPS 2 Status Now',
    'dash.ai2.fetchErr': 'Failed to load VPS 2 status.',

    'dash.pool.title': 'API Key Pool Usage',
    'dash.pool.allStatus': 'All statuses',
    'dash.pool.healthy': 'Healthy (< 80%)',
    'dash.pool.warning': 'Warning (>= 80%)',
    'dash.pool.capped': 'Capped',
    'dash.upstream.title': 'Upstream Quota & Token Ledger',
    'dash.upstream.totalCap': 'Period calls',
    'dash.upstream.usedToday': 'Tokens used',
    'dash.upstream.remaining': 'Quota health',
    'dash.upstream.keysConnected': 'Connected keys & pools',
    'dash.upstream.waSessions': 'WhatsApp Cloud sessions',
    'dash.matrix.title': 'AI Model Matrix & Inference',
    'dash.media.title': 'Processed Message Types',
    'dash.dataset.title': 'Conversation History & Export',
    'dash.dataset.desc': 'Client-side search indexing and safe CSV formatting accelerated in browser via Rust WebAssembly.',
    'dash.dataset.searchPh': 'Search prompt, reply, WhatsApp number, Telegram ID, or model...',
    'dash.dataset.downloadCsv': 'Download CSV (WASM)',
    'dash.dataset.downloadJsonl': 'Download JSONL',
    'dash.dataset.empty': 'No conversation pairs matched the active filters.',
  },
};

interface I18nContextValue {
  lang: Lang;
  setLang: (next: Lang) => void;
  toggleLang: () => void;
  t: (key: string, fallback?: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'id',
  setLang: () => {},
  toggleLang: () => {},
  t: (key, fallback) => DICTIONARY.id[key] ?? fallback ?? key,
});

const STORAGE_KEY = 'freeaibot-lang';

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>('id');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'id') {
        setLangState(saved);
        document.documentElement.lang = saved;
      }
    } catch {}
  }, []);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next;
    }
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next: Lang = prev === 'id' ? 'en' : 'id';
      if (typeof document !== 'undefined') {
        document.documentElement.lang = next;
      }
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {}
      return next;
    });
  }, []);

  const t = useCallback(
    (key: string, fallback?: string) => DICTIONARY[lang][key] ?? DICTIONARY.id[key] ?? fallback ?? key,
    [lang],
  );

  return (
    <I18nContext.Provider value={{ lang, setLang, toggleLang, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}
