'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  GlobeLangIcon,
  RefreshSpinIcon,
  RelayMark,
  ShieldGateIcon,
  ThemeMoonIcon,
  ThemeSunIcon,
} from '@/components/icons/SwitchboardIcons';
import { AuthGateModal } from '@/components/dashboard/AuthGateModal';
import { DatasetExplorerPanel } from '@/components/dashboard/DatasetExplorerPanel';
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
type TabKey = 'overview' | 'providers' | 'models' | 'history';

const TOKEN_STORAGE_KEY = 'freeaibot_admin_token';
const EXP_STORAGE_KEY = 'freeaibot_admin_exp';

export function DashboardView() {
  const { theme, toggleTheme } = useTheme();
  const { lang, toggleLang, t } = useI18n();
  const isEn = lang === 'en';

  const [checkingSession, setCheckingSession] = useState(true);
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
    setAuthNotice(notice);
  }, []);

  const handleAuthLost = useCallback(() => {
    clearSession(
      isEn
        ? 'Session expired or invalidated. Please sign in again.'
        : 'Sesi berakhir atau tidak valid. Silakan masuk kembali.',
    );
  }, [clearSession, isEn]);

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
        } else {
          clearSession();
        }
      } catch {
        if (active) clearSession();
      } finally {
        if (active) setCheckingSession(false);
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

  if (checkingSession) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--bg)] px-4">
        <div className="flex items-center gap-3 rounded-lg bg-[var(--surface)] px-5 py-4 text-sm font-semibold text-[var(--ink)]">
          <RelayMark className="h-6 w-6 opacity-80" />
          <span>{isEn ? 'Verifying console session...' : 'Memeriksa sesi konsol...'}</span>
        </div>
      </div>
    );
  }

  if (!token) {
    return <AuthGateModal externalNotice={authNotice} onAuthenticated={handleAuthenticated} />;
  }

  const summary = stats?.summary || {};
  const topModel =
    stats?.modelsBreakdown && stats.modelsBreakdown.length > 0
      ? stats.modelsBreakdown[0]
      : null;

  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--ink)]">
      {/* Console sticky header */}
      <header className="sticky top-0 z-40 bg-[var(--bg)]">
        <div className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="group flex min-h-11 items-center gap-2.5 rounded-md pr-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)]">
                <RelayMark className="h-6 w-6" />
              </span>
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
              className={`hidden items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-semibold sm:inline-flex ${
                stats?.isDatabaseConnected === false
                  ? 'border-[var(--warn)] bg-[var(--warn-soft)] text-[var(--warn)]'
                  : 'border-[var(--ok)] bg-[var(--ok-soft)] text-[var(--ok)]'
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
            <button
              type="button"
              onClick={() => setAutoRefresh((prev) => !prev)}
              aria-pressed={autoRefresh}
              className={`inline-flex min-h-10 items-center gap-2 rounded-md border px-3 text-xs font-semibold transition-colors ${
                autoRefresh
                  ? 'border-[var(--ok)] bg-[var(--ok-soft)] text-[var(--ok)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)]'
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
            </button>

            <button
              type="button"
              onClick={() => setRefreshSignal((s) => s + 1)}
              disabled={loadingStats}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--border-strong)] disabled:opacity-50"
            >
              <RefreshSpinIcon className={`h-4 w-4 ${loadingStats ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">{t('dash.refresh')}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--border-strong)]"
            >
              {theme === 'dark' ? (
                <ThemeSunIcon className="h-4 w-4" />
              ) : (
                <ThemeMoonIcon className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={toggleLang}
              aria-label={t('nav.langSwitch')}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--border-strong)]"
            >
              <GlobeLangIcon className="h-4 w-4" />
              <span className="font-semibold uppercase tabular-nums">{lang}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-[var(--stop)] bg-[var(--stop-soft)] px-3 text-xs font-semibold text-[var(--stop)] transition-colors hover:bg-[var(--stop)] hover:text-[var(--bg)]"
            >
              <ShieldGateIcon className="h-4 w-4" />
              <span>{t('dash.logout')}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1280px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {/* Title & Global filter bar */}
        <section className="flex flex-col gap-4 pb-2 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
              {t('dash.title')}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
              {t('dash.desc')}
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:items-end">
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label={t('dash.filter.range')}
                className="flex flex-wrap items-center gap-1 rounded-md bg-[var(--surface)] p-1"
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
                      className={`min-h-10 rounded px-3 text-[13px] font-semibold transition-colors ${
                        selected
                          ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                          : 'text-[var(--ink-muted)] hover:bg-[var(--surface-sunken)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div
                role="group"
                aria-label={t('dash.filter.platform')}
                className="flex items-center gap-1 rounded-md bg-[var(--surface)] p-1"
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
                      className={`min-h-10 rounded px-3 text-[13px] font-semibold transition-colors ${
                        selected
                          ? 'bg-[var(--cobalt)] text-[var(--cobalt-ink)]'
                          : 'text-[var(--ink-muted)] hover:bg-[var(--surface-sunken)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="tabular-nums text-xs font-medium text-[var(--ink-faint)]">
              {t('dash.syncLabel')}: {lastSyncText}
            </div>
          </div>
        </section>

        {statsError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--stop)] bg-[var(--stop-soft)] px-4 py-3 text-xs text-[var(--stop)]"
          >
            <span>{statsError}</span>
            <button
              type="button"
              onClick={() => void fetchStats()}
              className="rounded border border-current px-2.5 py-1 font-semibold"
            >
              {isEn ? 'Retry' : 'Coba lagi'}
            </button>
          </div>
        )}

        {/* Executive KPI cards */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl bg-[var(--surface)] p-4">
            <div className="text-xs font-semibold text-[var(--ink-muted)]">
              {t('dash.kpi.msgs')} ({stats?.rangeLabel || range})
            </div>
            <div className="mt-2 tabular-nums font-[family-name:var(--font-display)] text-3xl font-bold text-[var(--ink)]">
              {loadingStats && !stats
                ? '--'
                : Number(summary.totalMessagesPeriod || 0).toLocaleString()}
            </div>
            <div className="mt-2 flex items-center gap-3 text-xs text-[var(--ink-muted)]">
              <span className="tabular-nums">
                WA: <strong className="text-[var(--ink)]">{summary.whatsappPeriod || 0}</strong>
              </span>
              <span className="tabular-nums">
                TG: <strong className="text-[var(--ink)]">{summary.telegramPeriod || 0}</strong>
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-[var(--surface)] p-4">
            <div className="text-xs font-semibold text-[var(--ink-muted)]">
              {t('dash.kpi.total')}
            </div>
            <div className="mt-2 tabular-nums font-[family-name:var(--font-display)] text-3xl font-bold text-[var(--ink)]">
              {loadingStats && !stats
                ? '--'
                : Number(summary.totalMessagesAllTime || 0).toLocaleString()}
            </div>
            <div className="mt-2 text-xs text-[var(--ink-muted)]">{t('dash.kpi.totalSub')}</div>
          </div>

          <div className="rounded-xl bg-[var(--surface)] p-4">
            <div className="text-xs font-semibold text-[var(--ink-muted)]">
              {t('dash.kpi.calls')}
            </div>
            <div className="mt-2 tabular-nums font-[family-name:var(--font-display)] text-3xl font-bold text-[var(--ink)]">
              {loadingStats && !stats
                ? '--'
                : Number(summary.totalCallsPeriod || 0).toLocaleString()}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
              <span className="tabular-nums">
                {formatExactTokens(Number(summary.totalTokensPeriod || 0))}
              </span>
              <span>·</span>
              <span className="tabular-nums">
                {summary.totalKeys || 0} {t('dash.kpi.keysMonitored')}
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-[var(--surface)] p-4">
            <div className="text-xs font-semibold text-[var(--ink-muted)]">
              {t('dash.kpi.topModel')}
            </div>
            <div
              className="mt-2 truncate text-base font-bold text-[var(--accent)]"
              title={topModel?.name || stats?.activeModel || ''}
            >
              <code>{topModel?.name || stats?.activeModel || '--'}</code>
            </div>
            <div className="mt-2 text-xs text-[var(--ink-muted)]">
              {topModel
                ? `${topModel.count.toLocaleString()} ${isEn ? 'calls' : 'panggilan'}`
                : t('dash.kpi.topModelSub')}
            </div>
          </div>
        </section>

        {/* Primary Switchboard Navigation Tabs */}
        <nav
          role="tablist"
          aria-label={isEn ? 'Dashboard sections' : 'Bagian konsol'}
          className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[var(--surface)] p-1.5"
        >
          {(
            [
              { id: 'overview', label: t('dash.tab.overview') },
              { id: 'providers', label: t('dash.tab.providers') },
              { id: 'models', label: t('dash.tab.models') },
              { id: 'history', label: t('dash.tab.history') },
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
                className={`min-h-11 flex-1 whitespace-nowrap rounded-md px-4 text-xs font-bold tracking-wide transition-colors sm:flex-none sm:text-sm ${
                  selected
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'text-[var(--ink-muted)] hover:bg-[var(--surface-sunken)] hover:text-[var(--ink)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Active View Panel */}
        <div role="tabpanel">
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <VpsControlDeck
                kind="baileys"
                token={token}
                refreshSignal={refreshSignal}
                onAuthLost={handleAuthLost}
              />
              <VpsControlDeck
                kind="localai"
                token={token}
                refreshSignal={refreshSignal}
                onAuthLost={handleAuthLost}
              />
            </div>
          )}

          {activeTab === 'providers' && stats && <PoolsAndUpstreamPanel stats={stats} />}
          {activeTab === 'providers' && !stats && (
            <div className="h-48 rounded-xl bg-[var(--surface)] opacity-70" />
          )}

          {activeTab === 'models' && stats && <ModelMatrixPanel stats={stats} />}
          {activeTab === 'models' && !stats && (
            <div className="h-48 rounded-xl bg-[var(--surface)] opacity-70" />
          )}

          {activeTab === 'history' && (
            <DatasetExplorerPanel
              token={token}
              range={range}
              platform={platform}
              modelOptions={stats?.modelsBreakdown || []}
              refreshSignal={refreshSignal}
              onAuthLost={handleAuthLost}
            />
          )}
        </div>
      </main>

      <footer className="mt-10 bg-[var(--surface)]/75">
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
      </footer>
    </div>
  );
}
