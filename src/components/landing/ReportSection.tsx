'use client';

import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AnimatedCheckIcon } from '@/components/icons/SwitchboardIcons';
import {
  MagneticWrap,
  ScrollReveal,
  SPRING_TACTILE,
} from '@/components/motion/MotionPrimitives';
import { useI18n } from '@/lib/i18n';

const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;

function compressImage(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 1600;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        if (scale >= 1 && file.size <= MAX_ATTACHMENT_BYTES) {
          resolve(String(reader.result));
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => resolve(String(reader.result));
      img.src = String(reader.result);
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

export function ReportSection() {
  const { lang, t } = useI18n();
  const [pesan, setPesan] = useState('');
  const [attachment, setAttachment] = useState<string>('');
  const [statusKind, setStatusKind] = useState<'idle' | 'info' | 'ok' | 'error'>('idle');
  const [statusText, setStatusText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [shaking, setShaking] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pesanRef = useRef<HTMLTextAreaElement>(null);

  const triggerShake = () => {
    setShaking(false);
    requestAnimationFrame(() => {
      setShaking(true);
      setTimeout(() => setShaking(false), 380);
    });
  };

  const resetAttachment = () => {
    setAttachment('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      resetAttachment();
      return;
    }
    if (!/^image\//i.test(file.type)) {
      setStatusKind('error');
      setStatusText(
        lang === 'en' ? 'Attachment must be an image file.' : 'Lampiran harus berupa gambar.',
      );
      resetAttachment();
      triggerShake();
      return;
    }
    setStatusKind('info');
    setStatusText(lang === 'en' ? 'Compressing image...' : 'Menyiapkan gambar...');
    const dataUrl = await compressImage(file);
    if (!dataUrl) {
      setStatusKind('error');
      setStatusText(
        lang === 'en' ? 'Failed to read image file.' : 'Gagal membaca gambar. Coba file lain.',
      );
      resetAttachment();
      triggerShake();
      return;
    }
    const b64 = dataUrl.split(',')[1] || '';
    const bytes = Math.floor((b64.length * 3) / 4);
    if (bytes > MAX_ATTACHMENT_BYTES) {
      setStatusKind('error');
      setStatusText(
        lang === 'en'
          ? 'Compressed image still exceeds 2 MB. Crop first.'
          : 'Gambar masih melebihi 2 MB setelah dikompres. Potong dulu ya.',
      );
      resetAttachment();
      triggerShake();
      return;
    }
    setAttachment(dataUrl);
    setStatusKind('ok');
    setStatusText(
      lang === 'en'
        ? `Image ready (${Math.round(bytes / 1024)} KB).`
        : `Gambar siap (${Math.round(bytes / 1024)} KB).`,
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pesan.trim();
    if (trimmed.length < 5) {
      setStatusKind('error');
      setStatusText(
        lang === 'en'
          ? 'Describe the issue first (minimum 5 characters).'
          : 'Ceritakan dulu masalahnya (minimal 5 karakter).',
      );
      triggerShake();
      pesanRef.current?.focus();
      return;
    }
    if (trimmed.length > 8000) {
      setStatusKind('error');
      setStatusText(
        lang === 'en'
          ? 'Report is too long (maximum 8,000 characters).'
          : 'Laporan terlalu panjang (maks 8.000 karakter).',
      );
      triggerShake();
      return;
    }

    setSubmitting(true);
    setStatusKind('info');
    setStatusText(t('lapor.sending'));

    try {
      const res = await fetch('/api/laporan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pesan: trimmed,
          lampiran: attachment || undefined,
          halaman: typeof window !== 'undefined' ? window.location.pathname : '/',
          platform: 'landing',
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; pesan?: string; error?: string } | null;
      if (res.ok && json?.ok) {
        setStatusKind('ok');
        setStatusText(
          json.pesan ||
            (lang === 'en'
              ? 'Thank you, your report has been delivered.'
              : 'Terima kasih, laporanmu sudah terkirim.'),
        );
        setPesan('');
        resetAttachment();
      } else {
        setStatusKind('error');
        setStatusText(
          json?.error ||
            (lang === 'en' ? 'Failed to send report.' : 'Gagal mengirim laporan. Coba lagi ya.'),
        );
        triggerShake();
      }
    } catch {
      setStatusKind('error');
      setStatusText(
        lang === 'en'
          ? 'Connection error while submitting.'
          : 'Koneksi bermasalah saat mengirim laporan.',
      );
      triggerShake();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id="lapor"
      className="mx-auto w-full max-w-[1220px] px-4 py-16 sm:px-6 lg:py-24"
      aria-labelledby="lapor-heading"
    >
      <ScrollReveal direction="scale" amount={0.15}>
        <div className="grid gap-8 rounded-2xl bg-[var(--surface)] p-5 sm:p-8 lg:grid-cols-12">
          <ScrollReveal direction="left" delay={0.05} className="flex flex-col justify-between gap-4 lg:col-span-5">
            <div>
              <h2
                id="lapor-heading"
                className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-[var(--ink)] sm:text-4xl"
              >
                {t('lapor.heading')}
              </h2>
              <p className="mt-3 max-w-[48ch] text-base leading-relaxed text-[var(--ink-muted)]">
                {t('lapor.subheading')}
              </p>
            </div>

            <p className="max-w-[48ch] rounded-xl bg-[var(--bg)] p-4 text-sm leading-relaxed text-[var(--ink-muted)]">
              {t('lapor.note')}
            </p>
          </ScrollReveal>

          <ScrollReveal direction="right" delay={0.1} className="lg:col-span-7">
            <form
              onSubmit={handleSubmit}
              noValidate
              className={`t-shake space-y-4 ${shaking ? 'is-shaking' : ''}`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="lapor-pesan"
                    className="block text-sm font-semibold text-[var(--ink)]"
                  >
                    {t('lapor.label')} <span className="text-[var(--accent)]">*</span>
                  </label>
                  <span className="text-[12px] text-[var(--ink-faint)] tabular-nums">
                    {pesan.length} / 8000
                  </span>
                </div>
                <textarea
                  ref={pesanRef}
                  id="lapor-pesan"
                  name="pesan"
                  rows={5}
                  required
                  value={pesan}
                  onChange={(e) => setPesan(e.target.value)}
                  placeholder={t('lapor.placeholder')}
                  className="mt-1.5 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] p-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] transition-colors focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="lapor-gambar"
                  className="block text-sm font-semibold text-[var(--ink)]"
                >
                  {t('lapor.labelFile')}
                </label>
                <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                  <input
                    ref={fileInputRef}
                    id="lapor-gambar"
                    name="gambar"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleFileChange}
                    className="block min-h-11 max-w-full cursor-pointer rounded-lg bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--ink-muted)] file:mr-3 file:rounded file:border-0 file:bg-[var(--surface-sunken)] file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-[var(--ink)]"
                  />
                  {attachment && (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      onClick={() => {
                        resetAttachment();
                        setStatusText('');
                        setStatusKind('idle');
                      }}
                      className="inline-flex min-h-11 items-center rounded-lg bg-[var(--bg)] px-3.5 text-sm font-semibold text-[var(--stop)] hover:bg-[var(--stop-soft)]"
                    >
                      {t('lapor.hapusFile')}
                    </motion.button>
                  )}
                </div>
                <p className="mt-1.5 text-sm text-[var(--ink-muted)]">{t('lapor.hintFile')}</p>

                <AnimatePresence>
                  {attachment && (
                    <motion.div
                      initial={{ opacity: 0, y: 10, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      transition={SPRING_TACTILE}
                      className="mt-3 overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] p-2"
                    >
                      <img
                        src={attachment}
                        alt="Pratinjau lampiran laporan"
                        className="max-h-48 rounded object-contain"
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <MagneticWrap strength={8}>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
                  >
                    {submitting ? t('lapor.sending') : t('lapor.kirim')}
                  </button>
                </MagneticWrap>

                <AnimatePresence mode="wait">
                  {statusText && (
                    <motion.div
                      key={`${statusKind}-${statusText}`}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0 }}
                      transition={SPRING_TACTILE}
                      role="status"
                      aria-live="polite"
                      className={`flex items-center gap-1.5 text-xs font-semibold ${
                        statusKind === 'ok'
                          ? 'text-[var(--ok)]'
                          : statusKind === 'error'
                            ? 'text-[var(--stop)]'
                            : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      {statusKind === 'ok' && <AnimatedCheckIcon className="h-4 w-4 shrink-0" />}
                      <span>{statusText}</span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </form>
          </ScrollReveal>
        </div>
      </ScrollReveal>
    </section>
  );
}
