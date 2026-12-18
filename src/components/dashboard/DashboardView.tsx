'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Lenis from 'lenis';
import { AnimatePresence, motion } from 'motion/react';
import {
  GlobeLangIcon,
  RefreshSpinIcon,
  RelayMark,
  ShieldGateIcon,
  ThemeMoonIcon,
  ThemeSunIcon,
} from '@/components/icons/SwitchboardIcons';
import {
  EASE_OUT_EXPO,
  KineticHeadline,
  ScrollProgressBar,
  ScrollReveal,
  SPRING_TACTILE,
} from '@/components/motion/MotionPrimitives';
import { AuthGateModal } from '@/components/dashboard/AuthGateModal';
import { DatasetExplorerPanel } from '@/components/dashboard/DatasetExplorerPanel';
import { Mem0MemoriesPanel } from '@/components/dashboard/Mem0MemoriesPanel';
import { ModelMatrixPanel } from '@/components/dashboard/ModelMatrixPanel';
import {
  formatExactTokens,
  PoolsAndUpstreamPanel,
} from '@/components/dashboard/PoolsAndUpstreamPanel';
import { VpsControlDeck } from '@/components/dashboard/VpsControlDeck';
import { useI18n } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import type { StatsResponse } from '@/types/dashboard';

type RangeKey = 'today' | '7d' | '14d' | '30d' | 'all';
type PlatformKey = 'all' | 'whatsapp' | 'telegram';
type TabKey = 'overview' | 'providers' | 'models' | 'history' | 'mem0';

const TOKEN_STORAGE_KEY = 'freeaibot_admin_token';
const EXP_STORAGE_KEY = 'freeaibot_admin_exp';

export function DashboardView() {
  const { theme, toggleTheme } = useTheme();
  const { lang, toggleLang, t } = useI18n();
  const isEn = lang === 'en';

  const [sessionState, setSessionState] = useState<'boot' | 'verifying' | 'locked' | 'authed'>('boot');
  const [token, setToken] = useState<string | null>(null);
  const [expiresAtMs, setExpiresAtMs] = useState<number>(0);
  const [authNotice, setAuthNotice] = useState<string>('');

  const [range, setRange] = useState<RangeKey>('7d');
  const [platform, setPlatform] = useState<PlatformKey>('all');
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsError, setStatsError] = useState('');
  const [lastSyncText, setLastSyncText] = useState('--:--:--');

  const clearSession = useCallback((notice = '') => {
    try {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      sessionStorage.removeItem(EXP_STORAGE_KEY);
    } catch {}
    setToken(null);
    setExpiresAtMs(0);
    setStats(null);
    setSessionState('locked');
    setAuthNotice(notice);
  }, []);

  const handleAuthLost = useCallback(() => {
    clearSession(
      isEn
        ? 'Session expired or invalidated. Please sign in again.'
        : 'Sesi berakhir atau tidak valid. Silakan masuk kembali.',
    );
  }, [clearSession, isEn]);

  // Smooth inertial scrolling on dashboard once unlocked
  useEffect(() => {
    if (!token || typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const lenis = new Lenis({
      lerp: 0.13,
      wheelMultiplier: 1.15,
      smoothWheel: true,
    });

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, [token]);

  useEffect(() => {
    let active = true;
    const verify = async () => {
      try {
        const savedToken = sessionStorage.getItem(TOKEN_STORAGE_KEY) || '';
        const savedExp = Number(sessionStorage.getItem(EXP_STORAGE_KEY) || 0);
        if (!savedToken || (savedExp > 0 && Date.now() > savedExp)) {
          clearSession();
          return;
        }
        setSessionState('verifying');
        const res = await fetch('/api/admin-otp?action=verify_session', {
          headers: { 'x-admin-token': savedToken },
          cache: 'no-store',
        });
        const data = await res.json();
        if (!active) return;
        if (res.ok && data?.valid) {
          setToken(savedToken);
          const nextExp = Number(data.expires_at || savedExp || Date.now() + 900_000);
          setExpiresAtMs(nextExp);
          sessionStorage.setItem(EXP_STORAGE_KEY, String(nextExp));
          setSessionState('authed');
        } else {
          clearSession();
        }
      } catch {
        if (active) clearSession();
      }
    };
    void verify();
    return () => {
      active = false;
    };
  }, [clearSession]);

  const handleAuthenticated = useCallback((newToken: string, expMs: number) => {
    try {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, newToken);
      sessionStorage.setItem(EXP_STORAGE_KEY, String(expMs));
    } catch {}
    setToken(newToken);
    setExpiresAtMs(expMs);
    setAuthNotice('');
    setSessionState('authed');
    setRefreshSignal((s) => s + 1);
  }, []);

  const handleLogout = useCallback(async () => {
    const activeToken = token;
    clearSession();
    if (!activeToken) return;
    try {
      await fetch('/api/admin-otp?action=logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': activeToken,
        },
        body: JSON.stringify({ action: 'logout', session_token: activeToken }),
      });
    } catch {}
  }, [clearSession, token]);

  const fetchStats = useCallback(async () => {
    if (!token) return;
    setLoadingStats(true);
    setStatsError('');
    try {
      const qs = new URLSearchParams({ range, platform });
      const res = await fetch(`/api/stats?${qs.toString()}`, {
        headers: { 'x-admin-token': token },
        cache: 'no-store',
      });
      if (res.status === 401 || res.status === 403) {
        handleAuthLost();
        return;
      }
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setStats(data as StatsResponse);
      setLastSyncText(
        new Date(data.serverTime || Date.now()).toLocaleTimeString(isEn ? 'en-US' : 'id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      );
    } catch (err) {
      setStatsError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to load telemetry from Supabase.'
            : 'Gagal memuat telemetri dari Supabase.',
      );
    } finally {
      setLoadingStats(false);
    }
  }, [handleAuthLost, isEn, platform, range, token]);

  useEffect(() => {
    if (!token) return;
    void fetchStats();
  }, [fetchStats, refreshSignal, token]);

  useEffect(() => {
    if (!token || !autoRefresh) return;
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (expiresAtMs > 0 && Date.now() > expiresAtMs) {
        handleAuthLost();
        return;
      }
      setRefreshSignal((s) => s + 1);
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, expiresAtMs, handleAuthLost, token]);

  const summary = stats?.summary || {};
  const topModel =
    stats?.modelsBreakdown && stats.modelsBreakdown.length > 0
      ? stats.modelsBreakdown[0]
      : null;

  const kpiCards = [
    {
      id: 'msgs',
      label: `${t('dash.kpi.msgs')} (${stats?.rangeLabel || range})`,
      value:
        loadingStats && !stats
          ? '--'
          : Number(summary.totalMessagesPeriod || 0).toLocaleString(),
      sub: (
        <div className="mt-2 flex items-center gap-3 text-xs text-[var(--ink-muted)]">
          <span className="tabular-nums">
            WA: <strong className="text-[var(--ink)]">{summary.whatsappPeriod || 0}</strong>
          </span>
          <span className="tabular-nums">
            TG: <strong className="text-[var(--ink)]">{summary.telegramPeriod || 0}</strong>
          </span>
        </div>
      ),
    },
    {
      id: 'total',
      label: t('dash.kpi.total'),
      value:
        loadingStats && !stats
          ? '--'
          : Number(summary.totalMessagesAllTime || 0).toLocaleString(),
      sub: <div className="mt-2 text-xs text-[var(--ink-muted)]">{t('dash.kpi.totalSub')}</div>,
    },
    {
      id: 'calls',
      label: t('dash.kpi.calls'),
      value:
        loadingStats && !stats
          ? '--'
          : Number(summary.totalCallsPeriod || 0).toLocaleString(),
      sub: (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
          <span className="tabular-nums">
            {formatExactTokens(Number(summary.totalTokensPeriod || 0))}
          </span>
          <span>·</span>
          <span className="tabular-nums">
            {summary.totalKeys || 0} {t('dash.kpi.keysMonitored')}
          </span>
        </div>
      ),
    },
    {
      id: 'top-model',
      label: t('dash.kpi.topModel'),
      value: topModel?.name || stats?.activeModel || '--',
      isCode: true,
      sub: (
        <div className="mt-2 text-xs text-[var(--ink-muted)]">
          {topModel
            ? `${topModel.count.toLocaleString()} ${isEn ? 'calls' : 'panggilan'}`
            : t('dash.kpi.topModelSub')}
        </div>
      ),
    },
  ];

  return (
    <AnimatePresence mode="wait">
      {sessionState === 'boot' ? (
        <div key="console-boot" className="min-h-dvh bg-[var(--bg)]" />
      ) : sessionState === 'verifying' ? (
        <motion.div
          key="console-checking"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
          className="flex min-h-dvh items-center justify-center bg-[var(--bg)] px-4"
        >
          <div className="flex items-center gap-3 rounded-xl bg-[var(--surface)] px-5 py-4 text-sm font-semibold text-[var(--ink)]">
            <motion.span
              animate={{ rotate: [0, 12, -12, 0] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
              className="inline-flex text-[var(--accent)]"
            >
              <RelayMark className="h-6 w-6" />
            </motion.span>
            <span>{isEn ? 'Verifying console session...' : 'Memeriksa sesi konsol...'}</span>
          </div>
        </motion.div>
      ) : !token ? (
        <AuthGateModal
          key="console-auth-gate"
          externalNotice={authNotice}
          onAuthenticated={handleAuthenticated}
        />
      ) : (
        <motion.div
          key="console-workspace"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          transition={{ duration: 0.42, ease: EASE_OUT_EXPO }}
          className="min-h-dvh bg-[var(--bg)] text-[var(--ink)]"
        >
          {/* Console sticky header */}
          <header className="sticky top-0 z-40 bg-[var(--bg)]">
            <div className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
              <div className="flex items-center gap-3">
                <Link
                  href="/"
                  className="group flex min-h-11 items-center gap-2.5 rounded-md pr-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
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
                    <span className="font-[family-name:var(--font-display)] text-base font-bold tracking-tight text-[var(--ink)]">
                      {t('dash.brand')}
                    </span>
                    <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                      {stats?.version ? `v${stats.version}` : 'Switchboard'} · {t('dash.backHome')}
                    </span>
                  </span>
                </Link>

                <span
                  className={`hidden items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold sm:inline-flex ${
                    stats?.isDatabaseConnected === false
                      ? 'bg-[var(--warn-soft)] text-[var(--warn)]'
                      : 'bg-[var(--ok-soft)] text-[var(--ok)]'
                  }`}
                >
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
                  <span>
                    {stats?.isDatabaseConnected === false
                      ? isEn
                        ? 'DB disconnected'
                        : 'DB terputus'
                      : t('dash.statusActive')}
                  </span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.95 }}
                  transition={SPRING_TACTILE}
                  onClick={() => setAutoRefresh((prev) => !prev)}
                  aria-pressed={autoRefresh}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-md px-3 text-xs font-semibold transition-colors ${
                    autoRefresh
                      ? 'bg-[var(--ok-soft)] text-[var(--ok)]'
                      : 'bg-[var(--surface)] text-[var(--ink-muted)]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${
                      autoRefresh ? 'bg-[var(--ok)]' : 'bg-[var(--ink-faint)]'
                    }`}
                  />
                  <span className="hidden sm:inline">
                    {autoRefresh ? t('dash.auto') : t('dash.autoOff')}
                  </span>
                </motion.button>

                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.94 }}
                  transition={SPRING_TACTILE}
                  onClick={() => setRefreshSignal((s) => s + 1)}
                  disabled={loadingStats}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)] disabled:opacity-50"
                >
                  <RefreshSpinIcon className={`h-4 w-4 ${loadingStats ? 'animate-spin' : ''}`} />
                  <span className="hidden md:inline">{t('dash.refresh')}</span>
                </motion.button>

                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.94 }}
                  transition={SPRING_TACTILE}
                  onClick={toggleTheme}
                  aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                  className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-md bg-[var(--surface)] px-2.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)]"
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
                </motion.button>

                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.94 }}
                  transition={SPRING_TACTILE}
                  onClick={toggleLang}
                  aria-label={t('nav.langSwitch')}
                  className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md bg-[var(--surface)] px-2.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)]"
                >
                  <GlobeLangIcon className="h-4 w-4" />
                  <span className="font-semibold uppercase tabular-nums">{lang}</span>
                </motion.button>

                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.94 }}
                  transition={SPRING_TACTILE}
                  onClick={() => void handleLogout()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-[var(--stop-soft)] px-3 text-xs font-semibold text-[var(--stop)] transition-colors hover:bg-[var(--stop)] hover:text-[var(--bg)]"
                >
                  <ShieldGateIcon className="h-4 w-4" />
                  <span>{t('dash.logout')}</span>
                </motion.button>
              </div>
            </div>
            <ScrollProgressBar />
          </header>

          <main className="mx-auto w-full max-w-[1280px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
            {/* Title & Global filter bar */}
            <section className="flex flex-col gap-4 pb-2 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <KineticHeadline
                  text={t('dash.title')}
                  className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl"
                />
                <motion.p
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: 0.14, ease: EASE_OUT_EXPO }}
                  className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]"
                >
                  {t('dash.desc')}
                </motion.p>
              </div>

              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.18, ease: EASE_OUT_EXPO }}
                className="flex flex-col gap-2.5 sm:items-end"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {/* Sliding spring Range selector */}
                  <div
                    role="group"
                    aria-label={t('dash.filter.range')}
                    className="flex flex-wrap items-center gap-1 rounded-lg bg-[var(--surface)] p-1"
                  >
                    {(
                      [
                        { id: 'today', label: t('dash.range.today') },
                        { id: '7d', label: t('dash.range.7d') },
                        { id: '14d', label: t('dash.range.14d') },
                        { id: '30d', label: t('dash.range.30d') },
                        { id: 'all', label: t('dash.filter.all') },
                      ] as const
                    ).map((item) => {
                      const selected = range === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setRange(item.id)}
                          className="relative min-h-10 rounded-md px-3 text-[13px] font-semibold"
                        >
                          {selected && (
                            <motion.span
                              layoutId="dash-range-pill"
                              transition={SPRING_TACTILE}
                              className="absolute inset-0 rounded-md bg-[var(--accent)]"
                            />
                          )}
                          <span
                            className={`relative z-10 transition-colors ${
                              selected
                                ? 'text-[var(--accent-ink)]'
                                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                            }`}
                          >
                            {item.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Sliding spring Platform selector */}
                  <div
                    role="group"
                    aria-label={t('dash.filter.platform')}
                    className="flex items-center gap-1 rounded-lg bg-[var(--surface)] p-1"
                  >
                    {(
                      [
                        { id: 'all', label: t('dash.filter.all') },
                        { id: 'whatsapp', label: 'WA' },
                        { id: 'telegram', label: 'TG' },
                      ] as const
                    ).map((item) => {
                      const selected = platform === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setPlatform(item.id)}
                          className="relative min-h-10 rounded-md px-3 text-[13px] font-semibold"
                        >
                          {selected && (
                            <motion.span
                              layoutId="dash-platform-pill"
                              transition={SPRING_TACTILE}
                              className="absolute inset-0 rounded-md bg-[var(--cobalt)]"
                            />
                          )}
                          <span
                            className={`relative z-10 transition-colors ${
                              selected
                                ? 'text-[var(--cobalt-ink)]'
                                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                            }`}
                          >
                            {item.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="tabular-nums text-xs font-medium text-[var(--ink-faint)]">
                  {t('dash.syncLabel')}: {lastSyncText}
                </div>
              </motion.div>
            </section>

            <AnimatePresence>
              {statsError && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={SPRING_TACTILE}
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[var(--stop-soft)] px-4 py-3 text-xs font-semibold text-[var(--stop)]"
                >
                  <span>{statsError}</span>
                  <button
                    type="button"
                    onClick={() => void fetchStats()}
                    className="rounded bg-[var(--bg)] px-2.5 py-1 font-semibold text-[var(--stop)]"
                  >
                    {isEn ? 'Retry' : 'Coba lagi'}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Executive KPI cards with staggered spring reveal + hover lift + value pop */}
            <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {kpiCards.map((card, idx) => (
                <motion.div
                  key={card.id}
                  initial={{ opacity: 0, y: 24, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  whileHover={{ y: -4 }}
                  transition={{
                    type: 'spring',
                    stiffness: 200,
                    damping: 22,
                    delay: 0.08 + idx * 0.06,
                  }}
                  className="rounded-xl bg-[var(--surface)] p-4"
                >
                  <div className="text-xs font-semibold text-[var(--ink-muted)]">
                    {card.label}
                  </div>
                  <AnimatePresence mode="wait" initial={false}>
                    {card.isCode ? (
                      <motion.div
                        key={card.value}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.18 }}
                        className="mt-2 truncate text-base font-bold text-[var(--accent)]"
                        title={card.value}
                      >
                        <code>{card.value}</code>
                      </motion.div>
                    ) : (
                      <motion.div
                        key={card.value}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.2 }}
                        className="mt-2 tabular-nums font-[family-name:var(--font-display)] text-3xl font-bold text-[var(--ink)]"
                      >
                        {card.value}
                      </motion.div>
                    )}
                  </AnimatePresence>
                  {card.sub}
                </motion.div>
              ))}
            </section>

            {/* Primary Switchboard Navigation Tabs with sliding spring pill */}
            <nav
              role="tablist"
              aria-label={isEn ? 'Dashboard sections' : 'Bagian konsol'}
              className="flex flex-wrap items-center gap-1.5 rounded-xl bg-[var(--surface)] p-1.5"
            >
              {(
                [
                  { id: 'overview', label: t('dash.tab.overview') },
                  { id: 'providers', label: t('dash.tab.providers') },
                  { id: 'models', label: t('dash.tab.models') },
                  { id: 'history', label: t('dash.tab.history') },
                  { id: 'mem0', label: t('dash.tab.mem0') },
                ] as const
              ).map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className="relative min-h-11 flex-1 whitespace-nowrap rounded-lg px-4 text-xs font-bold tracking-wide sm:flex-none sm:text-sm"
                  >
                    {selected && (
                      <motion.span
                        layoutId="dash-main-tab-pill"
                        transition={SPRING_TACTILE}
                        className="absolute inset-0 rounded-lg bg-[var(--accent)]"
                      />
                    )}
                    <span
                      className={`relative z-10 transition-colors ${
                        selected
                          ? 'text-[var(--accent-ink)]'
                          : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {tab.label}
                    </span>
                  </button>
                );
              })}
            </nav>

            {/* Active View Panel with smooth animated switch */}
            <div role="tabpanel">
              <AnimatePresence mode="wait" initial={false}>
                {activeTab === 'overview' && (
                  <motion.div
                    key="panel-overview"
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
                    className="space-y-6"
                  >
                    <VpsControlDeck
                      kind="baileys"
                      token={token}
                      refreshSignal={refreshSignal}
                      onAuthLost={handleAuthLost}
                    />
                    <VpsControlDeck
                      kind="mem0"
                      token={token}
                      refreshSignal={refreshSignal}
                      onAuthLost={handleAuthLost}
                    />
                  </motion.div>
                )}

                {activeTab === 'providers' && (
                  <motion.div
                    key="panel-providers"
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
                  >
                    {stats ? (
                      <PoolsAndUpstreamPanel stats={stats} />
                    ) : (
                      <div className="h-48 rounded-xl bg-[var(--surface)] opacity-70" />
                    )}
                  </motion.div>
                )}

                {activeTab === 'models' && (
                  <motion.div
                    key="panel-models"
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
                  >
                    {stats ? (
                      <ModelMatrixPanel stats={stats} />
                    ) : (
                      <div className="h-48 rounded-xl bg-[var(--surface)] opacity-70" />
                    )}
                  </motion.div>
                )}

                {activeTab === 'history' && (
                  <motion.div
                    key="panel-history"
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
                  >
                    <DatasetExplorerPanel
                      token={token}
                      range={range}
                      platform={platform}
                      modelOptions={stats?.modelsBreakdown || []}
                      refreshSignal={refreshSignal}
                      onAuthLost={handleAuthLost}
                    />
                  </motion.div>
                )}

                {activeTab === 'mem0' && token && (
                  <motion.div
                    key="panel-mem0"
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
                  >
                    <Mem0MemoriesPanel
                      token={token}
                      refreshSignal={refreshSignal}
                      onAuthLost={handleAuthLost}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </main>

          <footer className="mt-10 bg-[var(--surface)]/75">
            <ScrollReveal direction="up" amount={0.3}>
              <div className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-[var(--ink-muted)] sm:px-6">
                <span>{t('footer.suite')}</span>
                <div className="flex items-center gap-4">
                  <Link href="/" className="hover:text-[var(--ink)] hover:underline">
                    {t('footer.home')}
                  </Link>
                  <Link href="/privacy" className="hover:text-[var(--ink)] hover:underline">
                    {t('footer.privacy')}
                  </Link>
                </div>
              </div>
            </ScrollReveal>
          </footer>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
