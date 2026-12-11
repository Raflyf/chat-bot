'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Lenis from 'lenis';
import { motion, useScroll, useSpring, useTransform } from 'motion/react';
import { SiteHeader, type HealthBannerState } from '@/components/SiteHeader';
import {
  GitHubMarkIcon,
  TelegramCarrierIcon,
  WhatsAppCarrierIcon,
} from '@/components/icons/SwitchboardIcons';
import {
  EASE_OUT_EXPO,
  KineticHeadline,
  MagneticWrap,
  ScrollReveal,
  SPRING_TACTILE,
} from '@/components/motion/MotionPrimitives';
import { ChatPreview } from '@/components/landing/ChatPreview';
import { CapabilityShowcase } from '@/components/landing/CapabilityShowcase';
import { ReportSection } from '@/components/landing/ReportSection';
import { useI18n } from '@/lib/i18n';

const WA_PRIMARY_URL = 'https://wa.me/6283874640066';
const WA_BACKUP_FALLBACK = 'https://wa.me/6287789587654';
const SAFE_WA_RE = /^https:\/\/wa\.me\/\d{8,16}$/;
const TELEGRAM_URL = 'https://t.me/chatkita_bot';
const GITHUB_REPO_URL = 'https://github.com/Raflyf/chat-bot';

export function LandingView({ appVersion }: { appVersion: string }) {
  const { lang, t } = useI18n();
  const [health, setHealth] = useState<HealthBannerState | null>(null);
  const heroRef = useRef<HTMLElement>(null);

  const { scrollYProgress: heroProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const smoothHero = useSpring(heroProgress, { stiffness: 160, damping: 28 });
  const copyY = useTransform(smoothHero, [0, 1], [0, -34]);
  const stageY = useTransform(smoothHero, [0, 1], [0, 26]);

  // Keamanan Sesi: saat halaman utama dibuka, bersihkan token sesi admin
  useEffect(() => {
    try {
      sessionStorage.removeItem('freeaibot_admin_token');
      sessionStorage.removeItem('freeaibot_admin_exp');
      sessionStorage.removeItem('freeaibot_admin_session_token');
      sessionStorage.removeItem('freeaibot_admin_session_exp');
      localStorage.removeItem('freeaibot_admin_token');
      localStorage.removeItem('freeaibot_admin_exp');
      localStorage.removeItem('freeaibot_admin_session_token');
      localStorage.removeItem('freeaibot_admin_session_exp');
    } catch {}
  }, []);

  // Cek status WhatsApp & maintenance dari /api/health
  useEffect(() => {
    let mounted = true;
    fetch('/api/health', { cache: 'no-store' })
      .then((res) => res.json().catch(() => null))
      .then((data) => {
        if (!mounted || !data) return;
        const backupRaw = typeof data.whatsapp_backup_url === 'string' ? data.whatsapp_backup_url : '';
        setHealth({
          whatsappMaintenance: Boolean(data.whatsapp_maintenance),
          reason: typeof data.whatsapp_maintenance_alasan === 'string' ? data.whatsapp_maintenance_alasan : '',
          backupUrl: SAFE_WA_RE.test(backupRaw) ? backupRaw : WA_BACKUP_FALLBACK,
        });
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Smooth inertial scrolling via Lenis (nonaktif bila user prefer reduced motion)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const lenis = new Lenis({
      lerp: 0.13,
      wheelMultiplier: 1.15,
      smoothWheel: true,
    });

    const onWheel = (ev: WheelEvent) => {
      if (ev.deltaMode === 1 && lenis) {
        // Firefox DOM_DELTA_LINE normalization
      }
    };
    window.addEventListener('wheel', onWheel, { passive: true });

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('wheel', onWheel);
      lenis.destroy();
    };
  }, []);

  const isMaint = Boolean(health?.whatsappMaintenance);
  const waHref = isMaint ? (health?.backupUrl || WA_BACKUP_FALLBACK) : WA_PRIMARY_URL;

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader health={health} />

      <main className="flex-1">
        {/* Hero Split + Live Interactive Chat Playground */}
        <section
          ref={heroRef}
          className="relative mx-auto w-full max-w-[1220px] px-4 pt-10 pb-16 sm:px-6 lg:pt-16 lg:pb-24"
        >
          <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
            <motion.div style={{ y: copyY }} className="space-y-6 lg:col-span-6">
              <KineticHeadline
                text={t('hero.title')}
                className="font-[family-name:var(--font-display)] text-[clamp(2.5rem,5.2vw,4.75rem)] font-extrabold leading-[1.03] tracking-[-0.03em] text-[var(--ink)]"
              />

              <motion.p
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.22, ease: EASE_OUT_EXPO }}
                className="max-w-[54ch] text-base leading-relaxed text-[var(--ink-muted)] sm:text-lg"
              >
                {t('hero.sub')}
              </motion.p>

              {isMaint && (
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={SPRING_TACTILE}
                  role="status"
                  className="rounded-lg bg-[var(--warn-soft)] px-4 py-3 text-sm font-semibold text-[var(--warn)]"
                >
                  {lang === 'en'
                    ? `Primary WhatsApp Cloud is under maintenance${health?.reason ? ` (${health.reason})` : ''}. Traffic automatically routes to Backup WhatsApp and Telegram.`
                    : `WhatsApp Cloud utama sedang pemeliharaan${health?.reason ? ` (${health.reason})` : ''}. Tombol dialihkan ke nomor WhatsApp cadangan, Telegram aktif normal.`}
                </motion.div>
              )}

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.32, ease: EASE_OUT_EXPO }}
                className="flex flex-wrap items-center gap-3 pt-1"
              >
                <MagneticWrap>
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-wa inline-flex min-h-12 items-center justify-center gap-2.5 rounded-lg bg-[var(--carrier-wa)] px-5 py-3 text-base font-bold text-[var(--carrier-wa-ink)] transition-opacity duration-150 hover:opacity-95"
                  >
                    <WhatsAppCarrierIcon className="h-5 w-5 shrink-0" />
                    <span>{isMaint ? t('hero.cta.waBackup') : t('hero.cta.wa')}</span>
                  </a>
                </MagneticWrap>

                <MagneticWrap>
                  <a
                    href={TELEGRAM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-tele inline-flex min-h-12 items-center justify-center gap-2.5 rounded-lg bg-[var(--carrier-tg)] px-5 py-3 text-base font-bold text-[var(--carrier-tg-ink)] transition-opacity duration-150 hover:opacity-95"
                  >
                    <TelegramCarrierIcon className="h-5 w-5 shrink-0" />
                    <span>{t('hero.cta.tele')}</span>
                  </a>
                </MagneticWrap>

                <MagneticWrap strength={7}>
                  <a
                    href={GITHUB_REPO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[var(--surface)] px-4 py-3 text-sm font-bold text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-sunken)]"
                  >
                    <GitHubMarkIcon className="h-4 w-4 shrink-0" />
                    <span>{lang === 'en' ? 'Source on GitHub' : 'Repo GitHub'}</span>
                  </a>
                </MagneticWrap>
              </motion.div>

              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.5, delay: 0.48 }}
                className="pt-2"
              >
                <a
                  href="#fitur"
                  className="group inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)]"
                >
                  <span>{lang === 'en' ? 'Scroll to see capabilities & stickers' : 'Gulir untuk lihat kemampuan & stiker'}</span>
                  <motion.span
                    aria-hidden="true"
                    animate={{ y: [0, 4, 0] }}
                    transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                    className="inline-block text-[var(--accent)]"
                  >
                    ↓
                  </motion.span>
                </a>
              </motion.div>
            </motion.div>

            <motion.div
              style={{ y: stageY }}
              initial={{ opacity: 0, y: 36, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.6, delay: 0.16, ease: EASE_OUT_EXPO }}
              className="lg:col-span-6"
            >
              <ChatPreview />
            </motion.div>
          </div>
        </section>

        <CapabilityShowcase />
        <ReportSection />
      </main>

      <footer className="bg-[var(--surface)]">
        <ScrollReveal direction="up" amount={0.3}>
          <div className="mx-auto flex w-full max-w-[1220px] flex-col items-start justify-between gap-4 px-4 py-6 text-sm text-[var(--ink-muted)] sm:flex-row sm:items-center sm:px-6">
            <div className="font-medium">
              {t('footer.suite')} · {t('footer.ver')} <code className="font-bold text-[var(--ink)]">v{appVersion}</code>
            </div>
            <nav className="flex items-center gap-5" aria-label="Footer">
              <Link
                href="/privacy"
                className="inline-flex min-h-11 items-center font-semibold text-[var(--ink)] underline decoration-[var(--border-strong)] underline-offset-4 hover:decoration-[var(--accent)]"
              >
                {t('footer.privacy')}
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex min-h-11 items-center font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                {t('footer.console')}
              </Link>
            </nav>
          </div>
        </ScrollReveal>
      </footer>
    </div>
  );
}
