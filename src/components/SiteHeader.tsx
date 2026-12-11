'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  GitHubMarkIcon,
  GlobeLangIcon,
  RelayMark,
  ThemeMoonIcon,
  ThemeSunIcon,
} from '@/components/icons/SwitchboardIcons';
import { ScrollProgressBar, SPRING_TACTILE } from '@/components/motion/MotionPrimitives';
import { useTheme } from '@/lib/theme';
import { useI18n } from '@/lib/i18n';

const GITHUB_REPO_URL = 'https://github.com/Raflyf/chat-bot';

export interface HealthBannerState {
  whatsappMaintenance: boolean;
  reason?: string;
  backupUrl?: string;
}

interface SiteHeaderProps {
  health?: HealthBannerState | null;
  compact?: boolean;
}

export function SiteHeader({ health, compact = false }: SiteHeaderProps) {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const { lang, toggleLang, t } = useI18n();
  const isMaint = Boolean(health?.whatsappMaintenance);

  const handleBrandClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (pathname === '/') {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-[var(--bg)] transition-colors duration-200">
      <div className="mx-auto flex w-full max-w-[1220px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          href="/"
          onClick={handleBrandClick}
          className="group flex min-h-11 items-center gap-3 rounded-lg pr-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          <motion.span
            whileHover={{ rotate: -8, scale: 1.08 }}
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TACTILE}
            className="flex h-10 w-10 items-center justify-center rounded-md bg-[var(--surface)] text-[var(--ink)]"
          >
            <RelayMark className="h-6 w-6" />
          </motion.span>
          <span className="flex flex-col leading-tight">
            <span className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-[var(--ink)]">
              FreeAIBot
            </span>
            <span className="text-[13px] font-medium text-[var(--ink-muted)]">
              {t('nav.brandSub')}
            </span>
          </span>
        </Link>

        <div className="flex items-center gap-2 sm:gap-2.5">
          {!compact && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={SPRING_TACTILE}
              className={`status-pill hidden items-center gap-2 rounded-md px-3 py-1.5 text-[13px] font-semibold sm:inline-flex ${
                isMaint
                  ? 'status-pill--warn bg-[var(--warn-soft)] text-[var(--warn)]'
                  : 'bg-[var(--surface)] text-[var(--ink)]'
              }`}
              title={
                isMaint
                  ? `WhatsApp maintenance${health?.reason ? ` (${health.reason})` : ''}`
                  : t('nav.status')
              }
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  isMaint ? 'bg-[var(--warn)]' : 'bg-[var(--ok)]'
                }`}
              />
              <span>{isMaint ? t('nav.maint') : t('nav.status')}</span>
            </motion.div>
          )}

          <motion.a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TACTILE}
            aria-label="GitHub repository Raflyf/chat-bot"
            title="GitHub · Raflyf/chat-bot"
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md bg-[var(--surface)] px-3 text-[13px] font-semibold text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-sunken)]"
          >
            <GitHubMarkIcon className="h-4 w-4 shrink-0" />
            <span className="hidden md:inline">GitHub</span>
          </motion.a>

          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TACTILE}
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md bg-[var(--surface)] px-3 text-[13px] font-semibold text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-sunken)]"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={theme}
                initial={{ opacity: 0, rotate: -45, scale: 0.85 }}
                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                exit={{ opacity: 0, rotate: 45, scale: 0.85 }}
                transition={{ duration: 0.16 }}
                className="inline-flex"
              >
                {theme === 'dark' ? (
                  <ThemeSunIcon className="h-4 w-4" />
                ) : (
                  <ThemeMoonIcon className="h-4 w-4" />
                )}
              </motion.span>
            </AnimatePresence>
            <span className="hidden sm:inline">
              {theme === 'dark' ? t('nav.themeLight') : t('nav.themeDark')}
            </span>
          </motion.button>

          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TACTILE}
            onClick={toggleLang}
            aria-label={t('nav.langSwitch')}
            title={t('nav.langSwitch')}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md bg-[var(--surface)] px-3 text-[13px] font-semibold text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-sunken)]"
          >
            <GlobeLangIcon className="h-4 w-4" />
            <span className="font-semibold uppercase tabular-nums">{lang}</span>
          </motion.button>
        </div>
      </div>
      {!compact && <ScrollProgressBar />}
    </header>
  );
}
