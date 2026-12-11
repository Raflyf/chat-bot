'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  RelayMark,
  TelegramCarrierIcon,
  WhatsAppCarrierIcon,
} from '@/components/icons/SwitchboardIcons';
import {
  SPRING_BOUNCY,
  SPRING_TACTILE,
  TiltStage,
} from '@/components/motion/MotionPrimitives';
import { useI18n } from '@/lib/i18n';

interface ChatScenario {
  id: 'voice' | 'vision' | 'doc' | 'remind';
  labelId: string;
  labelEn: string;
  userTime: string;
  botTime: string;
  userTextId: string;
  userTextEn: string;
  botTextId: string;
  botTextEn: string;
  kind?: 'voice' | 'doc' | 'text';
  metaLabelId?: string;
  metaLabelEn?: string;
  stickerFile?: string;
  stickerAlt?: string;
}

interface ChatTurn {
  uid: string;
  role: 'user' | 'bot';
  text: string;
  time: string;
  kind?: 'voice' | 'doc' | 'text';
  metaLabel?: string;
  stickerFile?: string;
  stickerAlt?: string;
}

const WAVE_BARS = [10, 18, 26, 14, 28, 22, 12, 24, 30, 16, 20, 13, 25, 19, 11];

const CHAT_SCENARIOS: ChatScenario[] = [
  {
    id: 'voice',
    labelId: 'Pesan Suara',
    labelEn: 'Voice Note',
    kind: 'voice',
    metaLabelId: 'VN 0:07 · Whisper',
    metaLabelEn: 'VN 0:07 · Whisper',
    userTime: '19:02',
    botTime: '19:02',
    userTextId: 'Tolong ingetin jam 7 malam minum vitamin ya, sama cek prakiraan cuaca Bandung besok.',
    userTextEn: 'Remind me to take vitamins at 7 PM tonight, and check tomorrow weather in Bandung.',
    botTextId: 'Siap, pengingat minum vitamin jam 19.00 WIB sudah dicatat. Besok Bandung cenderung berawan cerah sekitar 20-27 C, aman untuk aktivitas luar.',
    botTextEn: 'Got it, vitamin reminder set for 7:00 PM WIB. Tomorrow in Bandung looks partly cloudy around 20-27 C.',
    stickerFile: '/stickers/stk_099.webp',
    stickerAlt: 'Stiker konfirmasi XIAP',
  },
  {
    id: 'vision',
    labelId: 'Foto & Stiker',
    labelEn: 'Photo & Sticker',
    kind: 'text',
    userTime: '20:14',
    botTime: '20:14',
    userTextId: '[Foto tangkapan layar error deploy] Kenapa build ini gagal di port 3000?',
    userTextEn: '[Deploy error screenshot] Why is this build failing on port 3000?',
    botTextId: 'Dari tangkapan layarnya, proses Node sebelumnya masih memegang port 3000 (EADDRINUSE). Hentikan proses aktif dulu sebelum menyalakan server ulang.',
    botTextEn: 'The screenshot shows an earlier Node process still binding port 3000 (EADDRINUSE). Stop that active process before restarting.',
    stickerFile: '/stickers/stk_094.webp',
    stickerAlt: 'Stiker Let Him Kuk',
  },
  {
    id: 'doc',
    labelId: 'Dokumen PDF',
    labelEn: 'PDF File',
    kind: 'doc',
    metaLabelId: 'Laporan_Q3.pdf · 14 hal',
    metaLabelEn: 'Report_Q3.pdf · 14 pages',
    userTime: '09:40',
    botTime: '09:40',
    userTextId: 'Rangkum poin utama pengeluarannya dong.',
    userTextEn: 'Summarize the key spending items.',
    botTextId: 'Total pengeluaran Q3 fokus di infrastruktur cloud (42%) dan operasional distribusi (31%). Rincian tabel halaman 6 mencatat penghematan 18% dibanding kuartal lalu.',
    botTextEn: 'Q3 expenses center on cloud infrastructure (42%) and distribution operations (31%). Page 6 shows an 18% reduction versus last quarter.',
  },
  {
    id: 'remind',
    labelId: 'Jadwal & Kas',
    labelEn: 'Schedule & Cashflow',
    kind: 'text',
    userTime: '08:15',
    botTime: '08:15',
    userTextId: 'Catat tadi beli kopi 28rb, sama ingetin besok jam 9 pagi meeting tim.',
    userTextEn: 'Log coffee expense 28k, and remind me tomorrow at 9 AM for team meeting.',
    botTextId: 'Pengeluaran kopi Rp 28.000 masuk ke rekap hari ini, dan pengingat meeting tim besok jam 09.00 WIB sudah tersimpan.',
    botTextEn: 'Logged 28,000 expense under today recap and scheduled your team meeting reminder for tomorrow at 9:00 AM.',
    stickerFile: '/stickers/stk_124.webp',
    stickerAlt: 'Stiker CATAT GUYS',
  },
];

function nowHHMM(): string {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());
}

function buildInteractiveReply(input: string, isEn: boolean): { text: string; stickerFile?: string; stickerAlt?: string } {
  const lower = input.toLowerCase();
  if (/inget|remind|jadwal|jam\s+\d|besok|meeting|alarm/.test(lower)) {
    return {
      text: isEn
        ? `Reminder parsed and queued from "${input.slice(0, 60)}". In live WhatsApp/Telegram chat, I will ping you right on schedule.`
        : `Pengingat dari "${input.slice(0, 60)}" langsung terbaca. Di chat asli WhatsApp/Telegram, bot akan mengirim pengingat tepat waktu.`,
      stickerFile: '/stickers/stk_099.webp',
      stickerAlt: 'Stiker XIAP',
    };
  }
  if (/catat|beli|uang|kas|kopi|makan|bayar|\d+\s*(rb|ribu|k|jt)/.test(lower)) {
    return {
      text: isEn
        ? 'Expense entry categorized into your private daily ledger. Send "/ringkasan" anytime for totals.'
        : 'Catatan pengeluaran otomatis dikelompokkan ke kas harianmu. Ketik "/ringkasan" kapan saja untuk melihat rekap.',
      stickerFile: '/stickers/stk_124.webp',
      stickerAlt: 'Stiker CATAT GUYS',
    };
  }
  if (/pdf|word|docx|dokumen|file|foto|gambar|error/.test(lower)) {
    return {
      text: isEn
        ? 'Send that document or screenshot directly in WhatsApp or Telegram. I extract text and keep context across follow-up turns.'
        : 'Kirim file atau tangkapan layar itu langsung di WhatsApp atau Telegram. Bot mengekstrak isinya dan mengingat konteks di pesan lanjutan.',
      stickerFile: '/stickers/stk_094.webp',
      stickerAlt: 'Stiker Let Him Kuk',
    };
  }
  if (/stiker|sticker|lucu|wkwk|haha/.test(lower)) {
    return {
      text: isEn
        ? '221 hand-labeled stickers are ready with cooldown protection so replies stay expressive.'
        : '221 stiker kontekstual siap membalas suasana obrolanmu lengkap dengan penjaga jeda biar tidak berlebihan.',
      stickerFile: '/stickers/stk_075.webp',
      stickerAlt: 'Stiker Ngakak',
    };
  }
  return {
    text: isEn
      ? `Received "${input.slice(0, 56)}". Ready to help with voice notes, PDFs, reminders, or everyday questions on WhatsApp and Telegram.`
      : `Pesan "${input.slice(0, 56)}" terbaca. Langsung mulai obrolan di WhatsApp atau Telegram untuk tes suara, dokumen, pengingat, dan stiker asli.`,
    stickerFile: '/stickers/stk_099.webp',
    stickerAlt: 'Stiker XIAP',
  };
}

function VoiceWaveform({ playing, onToggle }: { playing: boolean; onToggle: () => void }) {
  return (
    <div className="mb-2 flex items-center gap-2.5 rounded-xl bg-black/20 px-3 py-2">
      <button
        type="button"
        onClick={onToggle}
        aria-label={playing ? 'Pause voice preview' : 'Play voice preview'}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-xs font-bold text-white transition-colors hover:bg-white/25"
      >
        {playing ? 'II' : '>'}
      </button>
      <div className="flex flex-1 items-center gap-[3px]" aria-hidden="true">
        {WAVE_BARS.map((h, i) => (
          <motion.span
            key={i}
            className="w-[3px] rounded-full bg-white/85"
            animate={
              playing
                ? {
                    height: [Math.max(6, h * 0.45), h, Math.max(8, h * 0.55)],
                  }
                : { height: Math.max(8, h * 0.72) }
            }
            transition={
              playing
                ? {
                    duration: 0.65,
                    repeat: Infinity,
                    repeatType: 'mirror',
                    delay: i * 0.04,
                    ease: 'easeInOut',
                  }
                : { duration: 0.2 }
            }
          />
        ))}
      </div>
      <span className="text-[12px] font-semibold text-white/85 tabular-nums">0:07</span>
    </div>
  );
}

export function ChatPreview() {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';
  const [channel, setChannel] = useState<'wa' | 'tg'>('wa');
  const [activeId, setActiveId] = useState<ChatScenario['id']>('voice');
  const [typing, setTyping] = useState(false);
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [draft, setDraft] = useState('');
  const [customTurns, setCustomTurns] = useState<ChatTurn[] | null>(null);
  const timerRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const current = CHAT_SCENARIOS.find((s) => s.id === activeId) ?? CHAT_SCENARIOS[0];

  const scenarioTurns: ChatTurn[] = [
    {
      uid: `${current.id}-u-${lang}`,
      role: 'user',
      text: isEn ? current.userTextEn : current.userTextId,
      time: current.userTime,
      kind: current.kind,
      metaLabel: isEn ? current.metaLabelEn : current.metaLabelId,
    },
    {
      uid: `${current.id}-b-${lang}`,
      role: 'bot',
      text: isEn ? current.botTextEn : current.botTextId,
      time: current.botTime,
      stickerFile: current.stickerFile,
      stickerAlt: current.stickerAlt,
    },
  ];

  const visibleTurns = customTurns ?? (typing ? [scenarioTurns[0]] : scenarioTurns);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [visibleTurns.length, typing]);

  const selectScenario = (id: ChatScenario['id']) => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setCustomTurns(null);
    setVoicePlaying(false);
    setActiveId(id);
    setTyping(true);
    timerRef.current = window.setTimeout(() => {
      setTyping(false);
    }, 520);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || typing) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);

    const time = nowHHMM();
    const userTurn: ChatTurn = {
      uid: `u-${Date.now()}`,
      role: 'user',
      text: cleaned,
      time,
      kind: 'text',
    };
    const base = customTurns ? customTurns.slice(-2) : [];
    setCustomTurns([...base, userTurn]);
    setDraft('');
    setTyping(true);

    timerRef.current = window.setTimeout(() => {
      const reply = buildInteractiveReply(cleaned, isEn);
      setCustomTurns((prev) => [
        ...(prev ?? [userTurn]),
        {
          uid: `b-${Date.now()}`,
          role: 'bot',
          text: reply.text,
          time: nowHHMM(),
          stickerFile: reply.stickerFile,
          stickerAlt: reply.stickerAlt,
        },
      ]);
      setTyping(false);
    }, 640);
  };

  const userBubbleClass =
    channel === 'wa'
      ? 'bg-[var(--carrier-wa)] text-[var(--carrier-wa-ink)]'
      : 'bg-[var(--carrier-tg)] text-[var(--carrier-tg-ink)]';

  return (
    <TiltStage maxTilt={3.5}>
      <div
        data-ui="chat-preview"
        className="rounded-2xl bg-[var(--surface)] p-4 sm:p-5"
        aria-label={t('chat.title')}
      >
        {/* Top bar: Channel switcher + live indicator */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5">
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-[var(--ink)]">
              {t('chat.title')}
            </h2>
            <p className="mt-0.5 text-sm text-[var(--ink-muted)]">{t('chat.sub')}</p>
          </div>

          {/* Animated spring channel toggle */}
          <div
            role="group"
            aria-label={isEn ? 'Preview channel' : 'Kanal pratinjau'}
            className="inline-flex rounded-lg bg-[var(--bg)] p-1"
          >
            {(['wa', 'tg'] as const).map((ch) => {
              const active = channel === ch;
              return (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannel(ch)}
                  aria-pressed={active}
                  className="relative inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-[13px] font-semibold"
                >
                  {active && (
                    <motion.span
                      layoutId="chat-channel-pill"
                      transition={SPRING_TACTILE}
                      className={`absolute inset-0 rounded-md ${
                        ch === 'wa' ? 'bg-[var(--carrier-wa)]' : 'bg-[var(--carrier-tg)]'
                      }`}
                    />
                  )}
                  <span
                    className={`relative z-10 inline-flex items-center gap-1.5 ${
                      active
                        ? ch === 'wa'
                          ? 'text-[var(--carrier-wa-ink)]'
                          : 'text-[var(--carrier-tg-ink)]'
                        : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {ch === 'wa' ? (
                      <WhatsAppCarrierIcon className="h-3.5 w-3.5" />
                    ) : (
                      <TelegramCarrierIcon className="h-3.5 w-3.5" />
                    )}
                    <span>{ch === 'wa' ? 'WhatsApp' : 'Telegram'}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scenario selector pills */}
        <div className="flex flex-wrap gap-1.5 pb-3.5" role="tablist" aria-label={t('chat.title')}>
          {CHAT_SCENARIOS.map((item) => {
            const selected = !customTurns && item.id === activeId;
            return (
              <motion.button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={selected}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.95 }}
                transition={SPRING_TACTILE}
                onClick={() => selectScenario(item.id)}
                className={`min-h-10 rounded-lg px-3 text-[13px] font-semibold transition-colors duration-150 ${
                  selected
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'bg-[var(--bg)] text-[var(--ink)] hover:bg-[var(--surface-sunken)]'
                }`}
              >
                {isEn ? item.labelEn : item.labelId}
              </motion.button>
            );
          })}
        </div>

        {/* Clean dark chat canvas (no random background photo) */}
        <div className="rounded-xl bg-[var(--bg)] p-4">
          <div
            ref={scrollRef}
            className="min-h-[250px] max-h-[320px] space-y-3.5 overflow-y-auto pr-1"
          >
            <AnimatePresence mode="popLayout" initial={false}>
              {visibleTurns.map((turn) =>
                turn.role === 'user' ? (
                  <motion.div
                    key={turn.uid}
                    layout
                    initial={{ opacity: 0, x: 24, scale: 0.95 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    transition={SPRING_TACTILE}
                    className="flex justify-end"
                  >
                    <div
                      className={`max-w-[86%] rounded-2xl rounded-br-sm px-4 py-2.5 text-[15px] leading-relaxed ${userBubbleClass}`}
                    >
                      {turn.kind === 'voice' && (
                        <VoiceWaveform
                          playing={voicePlaying}
                          onToggle={() => setVoicePlaying((v) => !v)}
                        />
                      )}
                      {turn.kind === 'doc' && turn.metaLabel && (
                        <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-md bg-black/20 px-2.5 py-1 text-[12px] font-semibold">
                          <span>PDF</span>
                          <span>{turn.metaLabel}</span>
                        </div>
                      )}
                      <p>{turn.text}</p>
                      <div className="mt-1 text-right text-[12px] opacity-85 tabular-nums">
                        {turn.time}
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key={turn.uid}
                    layout
                    initial={{ opacity: 0, x: -24, y: 8, scale: 0.95 }}
                    animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    transition={SPRING_TACTILE}
                    className="flex items-start gap-2.5"
                  >
                    <span className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--surface)] text-[var(--ink)]">
                      <RelayMark className="h-5 w-5" />
                    </span>
                    <div className="max-w-[86%] space-y-2">
                      <div className="rounded-2xl rounded-bl-sm bg-[var(--surface)] px-4 py-3 text-[15px] leading-relaxed text-[var(--ink)]">
                        <p>{turn.text}</p>
                        <div className="mt-1 text-right text-[12px] text-[var(--ink-muted)] tabular-nums">
                          {turn.time}
                        </div>
                      </div>

                      {turn.stickerFile && (
                        <motion.div
                          initial={{ opacity: 0, scale: 0.82, rotate: -7 }}
                          animate={{ opacity: 1, scale: 1, rotate: -2 }}
                          whileHover={{ scale: 1.12, rotate: 3 }}
                          transition={SPRING_BOUNCY}
                          className="inline-flex cursor-pointer items-center rounded-xl bg-[var(--surface)] p-2"
                        >
                          <img
                            src={turn.stickerFile}
                            alt={turn.stickerAlt || 'Stiker respons bot'}
                            className="h-16 w-16 object-contain"
                          />
                        </motion.div>
                      )}
                    </div>
                  </motion.div>
                ),
              )}

              {typing && (
                <motion.div
                  key="typing-indicator"
                  initial={{ opacity: 0, y: 8, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  transition={{ duration: 0.18 }}
                  className="flex items-center gap-2.5"
                  aria-live="polite"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--surface)] text-[var(--ink)]">
                    <RelayMark className="h-5 w-5" />
                  </span>
                  <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-bl-sm bg-[var(--surface)] px-4 py-3">
                    {[0, 1, 2].map((dot) => (
                      <motion.span
                        key={dot}
                        className="h-2 w-2 rounded-full bg-[var(--accent)]"
                        animate={{ y: [0, -5, 0], opacity: [0.45, 1, 0.45] }}
                        transition={{
                          duration: 0.65,
                          repeat: Infinity,
                          delay: dot * 0.14,
                          ease: 'easeInOut',
                        }}
                      />
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Live interactive prompt bar */}
          <form onSubmit={handleSend} className="mt-3.5 flex items-center gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={140}
              aria-label={isEn ? 'Try typing a message to preview' : 'Coba ketik pesan untuk simulasi'}
              placeholder={
                isEn
                  ? 'Try typing: "remind me 8 PM" or "log coffee 25k"...'
                  : 'Coba ketik: "ingetin jam 8" atau "catat kopi 25rb"...'
              }
              className="min-h-11 flex-1 rounded-lg bg-[var(--surface)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:outline-2 focus:outline-[var(--accent)]"
            />
            <motion.button
              type="submit"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.94 }}
              transition={SPRING_TACTILE}
              disabled={!draft.trim() || typing}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-45"
            >
              {isEn ? 'Send' : 'Kirim'}
            </motion.button>
          </form>
        </div>
      </div>
    </TiltStage>
  );
}
