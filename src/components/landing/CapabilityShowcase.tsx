'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { AnimatedCheckIcon } from '@/components/icons/SwitchboardIcons';
import { COMMAND_SHOWCASE, CURATED_STICKERS } from '@/lib/bot-catalog';
import { useI18n } from '@/lib/i18n';

const CAPABILITY_POINTS = [
  {
    id: 'voice',
    titleId: 'Pesan Suara & Acapella',
    titleEn: 'Voice Notes & Acapella Replies',
    descId: 'Kirim rekaman suara VN di WhatsApp atau Telegram. Bot paham maksudnya lalu membalas teks atau suara Ogg/Opus secara natural.',
    descEn: 'Send voice notes on WhatsApp or Telegram. The assistant transcribes automatically and replies via text or natural speech.',
  },
  {
    id: 'docs',
    titleId: 'Baca PDF, Word & Gambar',
    titleEn: 'Inspect PDFs, Word & Photos',
    descId: 'Unggah laporan panjang `.pdf`, file `.docx`, maupun foto tangkapan layar. Jawaban tetap terhubung di giliran obrolan berikutnya.',
    descEn: 'Upload multi-page PDFs, DOCX files, or screenshots for focused summaries and multi-turn follow-up questions.',
  },
  {
    id: 'memory',
    titleId: 'Pengingat, Catatan & Kas',
    titleEn: 'Reminders, Notes & Expense Log',
    descId: 'Ketik kalimat biasa seperti jadwal besok atau pengeluaran harian. Semua tersimpan rapi dan terpisah aman antara chat pribadi dan grup.',
    descEn: 'Write natural reminders, to-dos, or daily spending. Persisted cleanly per account with strict group isolation.',
  },
  {
    id: 'stickers',
    titleId: '221 Stiker Kontekstual',
    titleEn: '221 Contextual Stickers',
    descId: 'Setiap stiker dilabeli manual berdasarkan maknanya dan dijaga jeda giliran agar pas dengan suasana obrolan.',
    descEn: 'Hand-labeled stickers paired with a cooldown guard so replies stay expressive without feeling repetitive.',
  },
];

const QUICK_COMMANDS = COMMAND_SHOWCASE.filter((item) =>
  ['remind', 'uang', 'ringkasan', 'catat', 'nimbrung', 'reset'].includes(item.command),
);

const GALLERY_STICKERS = CURATED_STICKERS.slice(0, 6);

export function CapabilityShowcase() {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const currentSticker = GALLERY_STICKERS[selectedIdx] ?? GALLERY_STICKERS[0];

  const handleCopy = (usage: string, command: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(usage).catch(() => {});
    }
    setCopiedCmd(command);
    window.setTimeout(() => {
      setCopiedCmd((prev) => (prev === command ? null : prev));
    }, 1500);
  };

  return (
    <section
      className="bg-[var(--surface)] py-14 lg:py-20"
      aria-labelledby="capability-heading"
    >
      <div className="mx-auto w-full max-w-[1220px] space-y-12 px-4 sm:px-6">
        {/* Top split: Editorial capabilities + Sticker selector */}
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          <div className="space-y-6 lg:col-span-6">
            <div>
              <h2
                id="capability-heading"
                className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-[var(--ink)] sm:text-4xl"
              >
                {t('cap.heading')}
              </h2>
              <p className="mt-2.5 max-w-[52ch] text-base leading-relaxed text-[var(--ink-muted)]">
                {t('cap.sub')}
              </p>
            </div>

            <ul className="space-y-5">
              {CAPABILITY_POINTS.map((item, idx) => (
                <motion.li
                  key={item.id}
                  initial={{ opacity: 0.4, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{ duration: 0.24, delay: idx * 0.04 }}
                  className="space-y-1"
                >
                  <h3 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--ink)]">
                    {isEn ? item.titleEn : item.titleId}
                  </h3>
                  <p className="max-w-[54ch] text-base leading-relaxed text-[var(--ink-muted)]">
                    {isEn ? item.descEn : item.descId}
                  </p>
                </motion.li>
              ))}
            </ul>
          </div>

          {/* Interactive Sticker Preview & Compact Shortcut Rail */}
          <div className="space-y-6 lg:col-span-6">
            <div data-ui="sticker-spotlight" className="rounded-xl bg-[var(--bg)] p-5">
              <div className="flex items-center gap-5">
                <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-sunken)] p-2">
                  <img
                    src={currentSticker.file}
                    alt={`Stiker ${currentSticker.caption}`}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <code className="rounded bg-[var(--surface-sunken)] px-2 py-0.5 text-[13px] font-bold text-[var(--accent)]">
                    stk/{currentSticker.tag}
                  </code>
                  <div className="mt-1.5 font-[family-name:var(--font-display)] text-lg font-bold text-[var(--ink)]">
                    {currentSticker.caption}
                  </div>
                  <p className="mt-1 max-w-[40ch] text-sm leading-relaxed text-[var(--ink-muted)]">
                    {isEn ? currentSticker.contextEn : currentSticker.contextId}
                  </p>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                {GALLERY_STICKERS.map((stk, idx) => {
                  const active = idx === selectedIdx;
                  return (
                    <motion.button
                      key={stk.file}
                      type="button"
                      initial={{ opacity: 0.45, scale: 0.96 }}
                      whileInView={{ opacity: 1, scale: 1 }}
                      viewport={{ once: true, amount: 0.2 }}
                      transition={{ duration: 0.2, delay: idx * 0.03 }}
                      onClick={() => setSelectedIdx(idx)}
                      aria-pressed={active}
                      aria-label={stk.caption}
                      className={`flex min-h-20 items-center justify-center rounded-lg p-2 transition-colors duration-150 ${
                        active
                          ? 'bg-[var(--accent)]/15'
                          : 'bg-[var(--surface)] hover:bg-[var(--surface-sunken)]'
                      }`}
                    >
                      <img
                        src={stk.file}
                        alt={stk.caption}
                        loading="lazy"
                        className="h-14 w-14 object-contain"
                      />
                    </motion.button>
                  );
                })}
              </div>
            </div>

            {/* Compact Popular Slash Shortcuts */}
            <div data-ui="quick-shortcuts" className="rounded-xl bg-[var(--bg)] p-5">
              <div className="text-base font-bold text-[var(--ink)]">
                {isEn ? 'Popular Shortcuts' : 'Pintasan Cepat'}
              </div>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                {isEn
                  ? 'Click any command below to copy, or just message the bot naturally.'
                  : 'Klik pintasan di bawah untuk menyalin, atau ketik kalimat biasa langsung ke bot.'}
              </p>

              <div className="mt-3.5 grid gap-2 sm:grid-cols-2">
                {QUICK_COMMANDS.map((cmd, idx) => {
                  const copied = copiedCmd === cmd.command;
                  return (
                    <motion.button
                      key={cmd.command}
                      type="button"
                      initial={{ opacity: 0.45, y: 6 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.2 }}
                      transition={{ duration: 0.2, delay: idx * 0.03 }}
                      onClick={() => handleCopy(cmd.usage, cmd.command)}
                      className="flex min-h-12 items-center justify-between gap-2 rounded-lg bg-[var(--surface)] px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-sunken)]"
                    >
                      <span className="min-w-0">
                        <code className="block truncate text-[13px] font-bold text-[var(--accent)]">
                          {cmd.usage}
                        </code>
                        <span className="block truncate text-[13px] text-[var(--ink-muted)]">
                          {isEn ? cmd.descEn : cmd.descId}
                        </span>
                      </span>
                      {copied && (
                        <AnimatedCheckIcon className="h-4 w-4 shrink-0 text-[var(--ok)]" />
                      )}
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
