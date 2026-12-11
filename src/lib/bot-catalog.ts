export interface CuratedStickerItem {
  tag: string;
  file: string;
  caption: string;
  contextId: string;
  contextEn: string;
}

export interface CommandShowcaseItem {
  command: string;
  usage: string;
  category: 'obrolan' | 'produktivitas' | 'keuangan' | 'grup';
  descId: string;
  descEn: string;
}

export interface MultimodalTrack {
  id: 'voice' | 'document' | 'vision' | 'memory';
  code: string;
  titleId: string;
  titleEn: string;
  summaryId: string;
  summaryEn: string;
  pipelineId: string[];
  pipelineEn: string[];
  sampleUser: string;
  sampleBot: string;
}

export const CURATED_STICKERS: CuratedStickerItem[] = [
  {
    tag: 'cook',
    file: '/stickers/stk_094.webp',
    caption: 'Let Him Kuk',
    contextId: 'Dukungan santai saat user memamerkan progress atau eksperimen.',
    contextEn: 'Lighthearted support when a user shows off progress or work.',
  },
  {
    tag: 'note',
    file: '/stickers/stk_124.webp',
    caption: 'CATAT GUYS',
    contextId: 'Pengingat visual ringan sesudah mencatat tugas atau catatan.',
    contextEn: 'Light visual cue right after saving a note or to-do item.',
  },
  {
    tag: 'fav',
    file: '/stickers/stk_027.webp',
    caption: 'MENAMBAHKAN KE FAVORIT',
    contextId: 'Reaksi saat percakapan memuat momen lucu atau fakta penting.',
    contextEn: 'Reaction when chat hits a funny or memorable moment.',
  },
  {
    tag: 'ok',
    file: '/stickers/stk_016.webp',
    caption: 'Kolay',
    contextId: 'Respon santai untuk permintaan sederhana atau konfirmasi cepat.',
    contextEn: 'Relaxed acknowledgment for simple tasks and quick confirmations.',
  },
  {
    tag: 'direct',
    file: '/stickers/stk_066.webp',
    caption: 'Terus terang',
    contextId: 'Saat bot memberi koreksi atau jawaban langsung tanpa basa-basi.',
    contextEn: 'When replying candidly without filler phrasing.',
  },
  {
    tag: 'noodle',
    file: '/stickers/stk_026.webp',
    caption: 'MENDING MASAK SARIMI',
    contextId: 'Membelokkan obrolan santai agar suasana tetap cair dan akrab.',
    contextEn: 'Keeps casual banter grounded when chat turns playful.',
  },
  {
    tag: 'wait',
    file: '/stickers/stk_093.webp',
    caption: 'Chotto Matte',
    contextId: 'Jeda sejenak saat menahan aksi atau menunggu klarifikasi user.',
    contextEn: 'Playful pause cue when clarifying or double-checking intent.',
  },
  {
    tag: 'yes',
    file: '/stickers/stk_099.webp',
    caption: 'XIAP',
    contextId: 'Konfirmasi ringkas untuk instruksi cepat, anti overuse (min. 5 giliran).',
    contextEn: 'Crisp confirmation cue guarded by a 5-turn anti-spam cooldown.',
  },
];

export const COMMAND_SHOWCASE: CommandShowcaseItem[] = [
  { command: 'start', usage: '/start', category: 'obrolan', descId: 'Mulai & sapa bot', descEn: 'Start & greet bot' },
  { command: 'help', usage: '/help', category: 'obrolan', descId: 'Daftar lengkap fitur & perintah', descEn: 'Full feature & command guide' },
  { command: 'tanya', usage: '/tanya <pertanyaan>', category: 'obrolan', descId: 'Tanya apa saja ke AI (teks, fakta web, kode)', descEn: 'Ask AI directly (text, web search, code)' },
  { command: 'salah', usage: '/salah <koreksi>', category: 'obrolan', descId: 'Simpan koreksi atau preferensi gaya bicara personal', descEn: 'Save personal correction or speech preference' },
  { command: 'reset', usage: '/reset', category: 'obrolan', descId: 'Mulai sesi baru dan bersihkan konteks lama', descEn: 'Start fresh session and clear active history' },
  { command: 'remind', usage: '/remind <menit> <pesan>', category: 'produktivitas', descId: 'Pengingat satu kali, berulang, atau H-N multi-hari', descEn: 'One-off, recurring, or multi-day reminder' },
  { command: 'catat', usage: '/catat <isi>', category: 'produktivitas', descId: 'Simpan catatan cepat dengan pelabelan topik', descEn: 'Save quick personal note' },
  { command: 'catatan', usage: '/catatan', category: 'produktivitas', descId: 'Lihat daftar catatan terakhir yang tersimpan', descEn: 'View recent saved notes' },
  { command: 'cari', usage: '/cari <kata>', category: 'produktivitas', descId: 'Cari isi catatan tersimpan berdasarkan kata kunci', descEn: 'Search saved notes by keyword' },
  { command: 'tugas', usage: '/tugas <isi>', category: 'produktivitas', descId: 'Tambah item baru ke daftar tugas pribadi', descEn: 'Add item to personal task list' },
  { command: 'list', usage: '/list', category: 'produktivitas', descId: 'Lihat daftar tugas aktif dan status selesai', descEn: 'View active task list and status' },
  { command: 'barang', usage: '/barang <item>', category: 'produktivitas', descId: 'Catat atau tampilkan daftar belanja', descEn: 'Log or view shopping list items' },
  { command: 'uang', usage: '/uang <nominal> <ket>', category: 'keuangan', descId: 'Catat pengeluaran harian dan kategorinya', descEn: 'Record daily expense and note' },
  { command: 'masuk', usage: '/masuk <nominal> <ket>', category: 'keuangan', descId: 'Catat pemasukan seperti gaji, bonus, atau komisi', descEn: 'Record income (salary, bonus, commission)' },
  { command: 'rekap', usage: '/rekap [hari]', category: 'keuangan', descId: 'Rekap arus kas pemasukan dan pengeluaran', descEn: 'Cashflow summary over chosen days' },
  { command: 'hapusuang', usage: '/hapusuang <nomor>', category: 'keuangan', descId: 'Hapus entri keuangan berdasarkan nomor urut per-user', descEn: 'Remove financial entry by per-user index' },
  { command: 'ringkasan', usage: '/ringkasan', category: 'keuangan', descId: 'Ringkasan gabungan keuangan, tugas, pengingat, & catatan', descEn: 'Unified finance, tasks, reminders & notes digest' },
  { command: 'nimbrung', usage: '/nimbrung', category: 'grup', descId: 'Mode grup: bot ikut merespons aktif di obrolan grup', descEn: 'Group mode: allow proactive contextual replies' },
  { command: 'mention', usage: '/mention', category: 'grup', descId: 'Mode grup: balas hanya saat ditag atau direply', descEn: 'Group mode: reply only on @mention or quote' },
  { command: 'diam', usage: '/diam', category: 'grup', descId: 'Mode grup (admin): bisukan total di grup terkait', descEn: 'Group mode (admin): mute bot completely in group' },
  { command: 'statusgrup', usage: '/statusgrup', category: 'grup', descId: 'Cek mode aktif bot di grup saat ini', descEn: 'Check active bot mode in current group' },
];

export const MULTIMODAL_TRACKS: MultimodalTrack[] = [
  {
    id: 'voice',
    code: 'VN-OPUS',
    titleId: 'Pesan Suara Whisper & Balasan Ogg/Opus',
    titleEn: 'Whisper Voice Notes & Ogg/Opus Replies',
    summaryId: 'Rekaman suara di WhatsApp atau Telegram ditranskripsi oleh Groq Whisper Large v3 / Cloudflare Whisper, dijawab oleh router AI, dan dapat membalas balik berupa Voice Note Ogg/Opus atau nyanyi acapella.',
    summaryEn: 'Incoming WhatsApp or Telegram voice notes run through Groq Whisper Large v3 / Cloudflare Whisper and reply either as text or synthesized Ogg/Opus voice notes.',
    pipelineId: ['Input Audio .ogg/.m4a', 'Groq Whisper / CF Whisper', 'Router AI 6-Tier', 'Edge TTS / Supertonic + Opus Encoder'],
    pipelineEn: ['Incoming Audio .ogg/.m4a', 'Groq Whisper / CF Whisper', '6-Tier AI Router', 'Edge TTS / Supertonic + Opus Encoder'],
    sampleUser: '[Voice Note 0:08] Tolong ingetin jam 7 malam minum vitamin ya, terus kabarin kalau besok hujan di Bandung.',
    sampleBot: 'Siap, pengingat minum vitamin jam 19.00 WIB sudah dicatat. Untuk prakiraan cuaca Bandung besok, saya cek data terkininya dulu ya.',
  },
  {
    id: 'document',
    code: 'DOC-PARSE',
    titleId: 'Audit Dokumen PDF, Word, Excel, & Teks',
    titleEn: 'PDF, Word, Spreadsheet & Text Inspection',
    summaryId: 'Berkas .pdf dievaluasi lewat Gemini PDF native atau OpenRouter file-parser, sementara .docx diurai via Mammoth plus ekstraksi maksimal 3 gambar tertanam melalui rantai vision.',
    summaryEn: 'PDFs go through Gemini native PDF or OpenRouter file-parser, while .docx files are parsed locally with Mammoth alongside up to 3 embedded images routed to vision.',
    pipelineId: ['Cek Ekstensi & Magic Bytes', 'Gemini Native PDF / Mammoth', 'Simpan Ringkasan ke Tabel documents', 'Tanya Jawab Lintas Giliran'],
    pipelineEn: ['Magic Bytes Guard', 'Gemini Native PDF / Mammoth', 'Store Digest in documents Table', 'Multi-Turn Document Q&A'],
    sampleUser: '[Dokumen: Laporan_Q3.pdf] Ringkas poin pengeluarannya dong, bagian vendor mana yang paling tinggi?',
    sampleBot: 'Dari lampiran Laporan_Q3.pdf, pos terbesar ada di lisensi infrastruktur dan distribusi logistik. Rincian tabel halaman 4–6 menunjukkan selisih 18% dibanding kuartal lalu.',
  },
  {
    id: 'vision',
    code: 'VIS-CHAIN',
    titleId: 'Rantai Vision Khusus Foto & 221 Stiker',
    titleEn: 'Dedicated Vision Chain for Photos & 221 Stickers',
    summaryId: 'Foto dan stiker WebP transparan melewati prapemrosesan Sharp (latar putih PNG bila perlu) dan jalur visionChain terpisah: Groq Qwen 3.8 -> OpenRouter Nemotron 3.5 Super VL -> Gemini -> Cloudflare.',
    summaryEn: 'Photos and transparent WebP stickers pass through Sharp normalization and a dedicated visionChain order: Groq Qwen 3.8 -> OpenRouter Nemotron VL -> Gemini -> Cloudflare.',
    pipelineId: ['Normalisasi Sharp WebP -> PNG', 'Pencocokan Teks & Konteks Stiker', 'Rantai visionChain Berurut', 'Balas Teks Natural + Cooldown Stiker'],
    pipelineEn: ['Sharp WebP -> PNG Normalization', 'Sticker Text & Mood Context', 'Ordered visionChain', 'Natural Reply + 5-Turn Sticker Cooldown'],
    sampleUser: '[Gambar tangkapan layar terminal error] Kenapa kode deploy ini berhenti di port 3000?',
    sampleBot: 'Di tangkapan layar terlihat proses sebelumnya masih memegang port 3000 (EADDRINUSE). Hentikan PID aktif lebih dulu sebelum menyalakan server ulang.',
  },
  {
    id: 'memory',
    code: 'PG-RLS',
    titleId: 'Memori Persisten & Tabel Grup Terisolasi',
    titleEn: 'Persistent Memory & Isolated Group Tables',
    summaryId: 'Percakapan, preferensi `/salah`, zona waktu pengguna, tugas, pengeluaran, dan pengingat berulang tersimpan di Supabase PostgreSQL ber-RLS. Data grup dipisahkan penuh dari data obrolan privat.',
    summaryEn: 'Conversations, user corrections, timezones, todos, expenses, and recurring reminders persist in RLS-protected Supabase PostgreSQL, physically isolated per group vs private chat.',
    pipelineId: ['Normalisasi chat_id (wa_ / wa_baileys_group_)', 'Row Level Security Supabase', 'Deteksi Zona Waktu WIB/WITA/WIT/Global', 'Distilasi Ringkasan Akumulatif'],
    pipelineEn: ['Normalized chat_id Routing', 'Supabase Row Level Security', 'Per-User Timezone Inference', 'Cumulative Context Summarization'],
    sampleUser: '/ringkasan',
    sampleBot: 'Ringkasan aktif: 2 tugas belum selesai, 1 jadwal pengingat rutin (minum vitamin 19.00 WIB), dan selisih kas bulan ini tercatat rapi di database.',
  },
];
