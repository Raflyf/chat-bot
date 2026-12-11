'use client';

import React, { useRef, useState } from 'react';
import { AnimatePresence, motion, useScroll, useSpring, useTransform } from 'motion/react';
import { AnimatedCheckIcon } from '@/components/icons/SwitchboardIcons';
import {
  ScrollReveal,
  SPRING_BOUNCY,
  SPRING_TACTILE,
  TiltStage,
} from '@/components/motion/MotionPrimitives';
import { COMMAND_SHOWCASE, CURATED_STICKERS } from '@/lib/bot-catalog';
import { useI18n } from '@/lib/i18n';

const CAPABILITY_POINTS = [
  {
    id: 'voice',
    titleId: 'Pesan Suara & Acapella',
    titleEn: 'Voice Notes & Acapella Replies',
    descId: 'Kirim rekaman suara VN di WhatsApp atau Telegram. Bot paham maksudnya lalu membalas teks atau suara Ogg/Opus secara natural.',
    descEn: 'Send voice notes on WhatsApp or Telegram. The assistant transcribes automatically and replies via text or natural speech.',
    sampleId: 'Coba kirim: "Ingetin jam 7 malam minum vitamin ya"',
    sampleEn: 'Try saying: "Remind me at 7 PM to take vitamins"',
  },
  {
    id: 'docs',
    titleId: 'Baca PDF, Word & Gambar',
    titleEn: 'Inspect PDFs, Word & Photos',
    descId: 'Unggah laporan panjang `.pdf`, file `.docx`, maupun foto tangkapan layar. Jawaban tetap terhubung di giliran obrolan berikutnya.',
    descEn: 'Upload multi-page PDFs, DOCX files, or screenshots for focused summaries and multi-turn follow-up questions.',
    sampleId: 'Coba kirim file PDF lalu tanya: "Rangkum halaman 6"',
    sampleEn: 'Upload a PDF then ask: "Summarize page 6"',
  },
  {
    id: 'memory',
    titleId: 'Pengingat, Catatan & Kas',
    titleEn: 'Reminders, Notes & Expense Log',
    descId: 'Ketik kalimat biasa seperti jadwal besok atau pengeluaran harian. Semua tersimpan rapi dan terpisah aman antara chat pribadi dan grup.',
    descEn: 'Write natural reminders, to-dos, or daily spending. Persisted cleanly per account with strict group isolation.',
    sampleId: 'Coba ketik: "Catat beli kopi 28rb, besok jam 9 meeting"',
    sampleEn: 'Try typing: "Log coffee 28k, meeting tomorrow 9 AM"',
  },
  {
    id: 'stickers',
    titleId: '221 Stiker Kontekstual',
    titleEn: '221 Contextual Stickers',
    descId: 'Setiap stiker dilabeli manual berdasarkan maknanya dan dijaga jeda giliran agar pas dengan suasana obrolan.',
    descEn: 'Hand-labeled stickers paired with a cooldown guard so replies stay expressive without feeling repetitive.',
    sampleId: 'Klik stiker di samping untuk lihat pemicu reaksinya',
    sampleEn: 'Click any sticker beside to inspect its reply trigger',
  },
];

const QUICK_COMMANDS = COMMAND_SHOWCASE.filter((item) =>
  ['remind', 'uang', 'ringkasan', 'catat', 'nimbrung', 'reset'].includes(item.command),
);

const GALLERY_STICKERS = CURATED_STICKERS.slice(0, 6);

export function CapabilityShowcase() {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';
  const [activeCapId, setActiveCapId] = useState<string>(CAPABILITY_POINTS[0].id);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const sectionRef = useRef<HTMLElement>(null);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start end', 'end start'],
  });
  const smoothScroll = useSpring(scrollYProgress, { stiffness: 150, damping: 28 });
  const leftParallax = useTransform(smoothScroll, [0, 1], [26, -24]);
  const rightParallax = useTransform(smoothScroll, [0, 1], [48, -36]);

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
      id="fitur"
      ref={sectionRef}
      className="relative bg-[var(--surface)] py-16 lg:py-24"
      aria-labelledby="capability-heading"
    >
      <div className="mx-auto w-full max-w-[1220px] px-4 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          {/* Left column: Scroll-linked parallax + interactive capability rail */}
          <motion.div style={{ y: leftParallax }} className="space-y-6 lg:col-span-6">
            <ScrollReveal direction="up">
              <h2
                id="capability-heading"
                className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-[var(--ink)] sm:text-4xl"
              >
                {t('cap.heading')}
              </h2>
              <p className="mt-2.5 max-w-[52ch] text-base leading-relaxed text-[var(--ink-muted)]">
                {t('cap.sub')}
              </p>
            </ScrollReveal>

            <ul className="space-y-3">
              {CAPABILITY_POINTS.map((item, idx) => {
                const isActive = item.id === activeCapId;
                return (
                  <li key={item.id}>
                    <ScrollReveal direction="left" delay={idx * 0.08}>
                      <motion.button
                        type="button"
                        onClick={() => setActiveCapId(item.id)}
                        onMouseEnter={() => setActiveCapId(item.id)}
                        whileHover={{ x: 4 }}
                        whileTap={{ scale: 0.99 }}
                        transition={SPRING_TACTILE}
                        aria-expanded={isActive}
                        className={`relative w-full rounded-xl p-4 text-left transition-colors duration-150 ${
                          isActive ? 'bg-[var(--bg)]' : 'bg-transparent hover:bg-[var(--bg)]/60'
                        }`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="capability-active-bar"
                            transition={SPRING_TACTILE}
                            aria-hidden="true"
                            className="absolute top-3 bottom-3 left-0 w-1 rounded-full bg-[var(--accent)]"
                          />
                        )}
                        <div className="pl-2.5">
                          <h3 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--ink)]">
                            {isEn ? item.titleEn : item.titleId}
                          </h3>
                          <p className="mt-1 max-w-[54ch] text-sm leading-relaxed text-[var(--ink-muted)] sm:text-base">
                            {isEn ? item.descEn : item.descId}
                          </p>

                          <AnimatePresence initial={false}>
                            {isActive && (
                              <motion.div
                                initial={{ opacity: 0, height: 0, y: -4 }}
                                animate={{ opacity: 1, height: 'auto', y: 0 }}
                                exit={{ opacity: 0, height: 0, y: -4 }}
                                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                                className="overflow-hidden"
                              >
                                <div className="mt-2.5 inline-flex rounded-md bg-[var(--accent-soft)] px-3 py-1.5 text-[13px] font-semibold text-[var(--accent)]">
                                  {isEn ? item.sampleEn : item.sampleId}
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      </motion.button>
                    </ScrollReveal>
                  </li>
                );
              })}
            </ul>
          </motion.div>

          {/* Right column: Scroll-linked parallax + Interactive Sticker Stage & Copy Shortcuts */}
          <motion.div style={{ y: rightParallax }} className="space-y-6 lg:col-span-6">
            <ScrollReveal direction="right" delay={0.08}>
              <TiltStage maxTilt={4}>
                <div data-ui="sticker-spotlight" className="rounded-2xl bg-[var(--bg)] p-5">
                  <div className="flex min-h-[112px] items-center gap-5">
                    <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-[var(--surface)] p-2">
                      <AnimatePresence mode="popLayout" initial={false}>
                        <motion.img
                          key={currentSticker.file}
                          src={currentSticker.file}
                          alt={`Stiker ${currentSticker.caption}`}
                          initial={{ opacity: 0, scale: 0.78, rotate: -10 }}
                          animate={{ opacity: 1, scale: 1, rotate: 0 }}
                          exit={{ opacity: 0, scale: 0.82, rotate: 10 }}
                          transition={SPRING_BOUNCY}
                          className="h-full w-full object-contain"
                        />
                      </AnimatePresence>
                    </div>
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div
                        key={`${currentSticker.file}-${lang}`}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.18 }}
                        className="min-w-0"
                      >
                        <code className="rounded bg-[var(--surface)] px-2 py-0.5 text-[13px] font-bold text-[var(--accent)]">
                          stk/{currentSticker.tag}
                        </code>
                        <div className="mt-1.5 font-[family-name:var(--font-display)] text-lg font-bold text-[var(--ink)]">
                          {currentSticker.caption}
                        </div>
                        <p className="mt-1 max-w-[40ch] text-sm leading-relaxed text-[var(--ink-muted)]">
                          {isEn ? currentSticker.contextEn : currentSticker.contextId}
                        </p>
                      </motion.div>
                    </AnimatePresence>
                  </div>

                  {/* Interactive fan-lift sticker deck */}
                  <div className="mt-5 grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                    {GALLERY_STICKERS.map((stk, idx) => {
                      const active = idx === selectedIdx;
                      const tiltDeg = idx % 2 === 0 ? -5 : 5;
                      return (
                        <motion.button
                          key={stk.file}
                          type="button"
                          whileHover={{ y: -8, scale: 1.1, rotate: tiltDeg }}
                          whileTap={{ scale: 0.92 }}
                          transition={SPRING_BOUNCY}
                          onClick={() => setSelectedIdx(idx)}
                          aria-pressed={active}
                          aria-label={stk.caption}
                          className={`flex min-h-20 items-center justify-center rounded-xl p-2 transition-colors duration-150 ${
                            active
                              ? 'bg-[var(--accent)]/20'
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
              </TiltStage>
            </ScrollReveal>

            {/* Interactive Copy Shortcuts */}
            <ScrollReveal direction="up" delay={0.14}>
              <div data-ui="quick-shortcuts" className="rounded-2xl bg-[var(--bg)] p-5">
                <div className="text-base font-bold text-[var(--ink)]">
                  {isEn ? 'Popular Shortcuts' : 'Pintasan Cepat'}
                </div>
                <p className="mt-1 text-sm text-[var(--ink-muted)]">
                  {isEn
                    ? 'Click any command below to copy, or just message the bot naturally.'
                    : 'Klik pintasan di bawah untuk menyalin, atau ketik kalimat biasa langsung ke bot.'}
                </p>

                <div className="mt-3.5 grid gap-2 sm:grid-cols-2">
                  {QUICK_COMMANDS.map((cmd) => {
                    const copied = copiedCmd === cmd.command;
                    return (
                      <motion.button
                        key={cmd.command}
                        type="button"
                        whileHover={{ x: 4, scale: 1.01 }}
                        whileTap={{ scale: 0.96 }}
                        transition={SPRING_TACTILE}
                        onClick={() => handleCopy(cmd.usage, cmd.command)}
                        className="flex min-h-12 items-center justify-between gap-2 rounded-xl bg-[var(--surface)] px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-sunken)]"
                      >
                        <span className="min-w-0">
                          <code className="block truncate text-[13px] font-bold text-[var(--accent)]">
                            {cmd.usage}
                          </code>
                          <span className="block truncate text-[13px] text-[var(--ink-muted)]">
                            {isEn ? cmd.descEn : cmd.descId}
                          </span>
                        </span>
                        <AnimatePresence mode="wait" initial={false}>
                          {copied && (
                            <motion.span
                              key="copied-pill"
                              initial={{ opacity: 0, scale: 0.8, x: 6 }}
                              animate={{ opacity: 1, scale: 1, x: 0 }}
                              exit={{ opacity: 0, scale: 0.85 }}
                              transition={SPRING_BOUNCY}
                              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--ok-soft)] px-2 py-1 text-[12px] font-bold text-[var(--ok)]"
                            >
                              <AnimatedCheckIcon className="h-3.5 w-3.5" />
                              <span>{isEn ? 'Copied' : 'Salin'}</span>
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            </ScrollReveal>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
