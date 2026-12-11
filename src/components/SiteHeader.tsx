'use client';

import React from 'react';
import Link from 'next/link';
import {
  GlobeLangIcon,
  RelayMark,
  ThemeMoonIcon,
  ThemeSunIcon,
} from '@/components/icons/SwitchboardIcons';
import { useTheme } from '@/lib/theme';
import { useI18n } from '@/lib/i18n';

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
  const { theme, toggleTheme } = useTheme();
  const { lang, toggleLang, t } = useI18n();
  const isMaint = Boolean(health?.whatsappMaintenance);

  return (
    <header className="sticky top-0 z-40 bg-[var(--bg)] transition-colors duration-200">
      <div className="mx-auto flex w-full max-w-[1220px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="group flex min-h-11 items-center gap-3 rounded-lg pr-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-md bg-[var(--surface)] text-[var(--ink)] transition-transform duration-200 group-hover:-translate-y-0.5">
            <RelayMark className="h-6 w-6" />
          </span>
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
            <div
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
            </div>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md bg-[var(--surface)] px-3 text-[13px] font-semibold text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-sunken)] active:scale-[0.98]"
          >
            {theme === 'dark' ? (
              <ThemeSunIcon className="h-4 w-4" />
            ) : (
              <ThemeMoonIcon className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">
              {theme === 'dark' ? t('nav.themeLight') : t('nav.themeDark')}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleLang}
            aria-label={t('nav.langSwitch')}
            title={t('nav.langSwitch')}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md bg-[var(--surface)] px-3 text-[13px] font-semibold text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-sunken)] active:scale-[0.98]"
          >
            <GlobeLangIcon className="h-4 w-4" />
            <span className="font-semibold uppercase tabular-nums">{lang}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
