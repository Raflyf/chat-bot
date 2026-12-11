'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronFlipIcon } from '@/components/icons/SwitchboardIcons';
import {
  ScrollReveal,
  SPRING_TACTILE,
} from '@/components/motion/MotionPrimitives';
import type { StatsResponse } from '@/types/dashboard';
import { useI18n } from '@/lib/i18n';

interface PoolsAndUpstreamPanelProps {
  stats: StatsResponse;
}

const PROVIDERS = [
  { id: 'all', label: 'Semua' },
  { id: 'opencode', label: 'OpenCode' },
  { id: 'cloudflare', label: 'Cloudflare' },
  { id: 'groq', label: 'Groq' },
  { id: 'dreamprompting', label: 'DreamPrompting' },
  { id: 'openrouter', label: 'OpenRouter' },
  { id: 'gemini', label: 'Gemini' },
];

export function formatExactTokens(num: number, unit = 'Token'): string {
  const n = Number(num);
  if (!n || Number.isNaN(n) || n <= 0) return `0 ${unit}`;
  if (n < 100_000) return `${n.toLocaleString('id-ID')} ${unit}`;
  if (n < 1_000_000) {
    return `${(n / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 })}K ${unit}`;
  }
  return `${(n / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })}M ${unit}`;
}

function formatCooldownBadge(alasan?: string | null, sampai?: string | null): string {
  if (!alasan) return '';
  const nameMap: Record<string, string> = {
    neuron: 'neuron habis',
    rpd: 'limit harian',
    rpm: 'limit per menit',
    concurrency: 'kapasitas penuh',
    error: 'gangguan sesaat',
  };
  const label = nameMap[alasan] || alasan;
  if (!sampai) return `Beku (${label})`;
  try {
    const t = new Date(sampai).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
    });
    return `Beku (${label}, s.d. ${t} UTC)`;
  } catch {
    return `Beku (${label})`;
  }
}

export function PoolsAndUpstreamPanel({ stats }: PoolsAndUpstreamPanelProps) {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';
  const [providerFilter, setProviderFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'healthy' | 'warning' | 'capped'>('all');
  const [expandedPools, setExpandedPools] = useState<Record<string, boolean>>({});

  const pools = stats.pools ?? stats.providers ?? [];
  const filteredPools = useMemo(
    () => pools.filter((p) => providerFilter === 'all' || p.kind === providerFilter),
    [pools, providerFilter],
  );

  const ws = stats.webSearch;
  const waMonthly = stats.summary?.whatsappMonthlySessions;
  const totalAllKeys = pools.reduce((acc, p) => acc + (p.keys?.length || 0), 0);
  const cappedKeys = pools.reduce(
    (acc, p) => acc + (p.keys || []).filter((k) => k.status === 'capped').length,
    0,
  );

  return (
    <div className="space-y-6">
      {/* API Key Pools Header + Filters */}
      <ScrollReveal direction="up">
        <section className="rounded-2xl bg-[var(--surface)] p-5">
          <div className="flex flex-col gap-4 pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--ink)]">
                {t('dash.pool.title')}
              </h2>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                {stats.range === 'today'
                  ? isEn
                    ? 'Daily reset follows each provider schedule; internal counts are not upstream balances.'
                    : 'Kuota harian dan cooldown mengikuti provider; angka bot bukan saldo upstream.'
                  : `${isEn ? 'Period accumulation' : 'Akumulasi Periode'}: ${stats.rangeLabel}`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap gap-1 rounded-lg bg-[var(--bg)] p-1">
                {PROVIDERS.map((pr) => {
                  const selected = providerFilter === pr.id;
                  return (
                    <button
                      key={pr.id}
                      type="button"
                      onClick={() => setProviderFilter(pr.id)}
                      className="relative min-h-10 rounded-md px-2.5 text-xs font-semibold"
                    >
                      {selected && (
                        <motion.span
                          layoutId="pool-provider-pill"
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
                        {pr.id === 'all' ? t('dash.filter.all') : pr.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <select
                aria-label="Filter status kunci"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'all' | 'healthy' | 'warning' | 'capped')
                }
                className="min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--ink)]"
              >
                <option value="all">{t('dash.pool.allStatus')}</option>
                <option value="healthy">{t('dash.pool.healthy')}</option>
                <option value="warning">{t('dash.pool.warning')}</option>
                <option value="capped">{t('dash.pool.capped')}</option>
              </select>
            </div>
          </div>

          {/* Provider Cards */}
          {filteredPools.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--ink-muted)]">
              {isEn ? 'No provider pools match this filter.' : 'Tidak ada pool provider sesuai filter.'}
            </div>
          ) : (
            <motion.div layout className="mt-5 grid gap-4 md:grid-cols-2">
              <AnimatePresence mode="popLayout">
                {filteredPools.map((pool, poolIdx) => {
                  const keys = (pool.keys || []).filter(
                    (k) => statusFilter === 'all' || k.status === statusFilter,
                  );
                  const isExpanded = Boolean(expandedPools[pool.kind]);
                  const visibleKeys = isExpanded ? keys : keys.slice(0, 4);
                  const usedDaily = pool.usedTodayDaily ?? pool.usedToday ?? pool.usedPeriod ?? 0;
                  const unitName = pool.satuanToken === 'neuron' ? 'neuron' : 'Token';
                  const poolTokenPct = pool.tokenPercent || 0;

                  return (
                    <motion.div
                      key={pool.kind}
                      layout
                      initial={{ opacity: 0, y: 18, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      whileHover={{ y: -3 }}
                      transition={{
                        type: 'spring',
                        stiffness: 200,
                        damping: 22,
                        delay: Math.min(poolIdx, 5) * 0.04,
                      }}
                      data-provider={pool.kind}
                      className="flex flex-col justify-between rounded-xl bg-[var(--bg)] p-4"
                    >
                      <div>
                        <div className="flex flex-wrap items-start justify-between gap-2 pb-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 rounded-full"
                                style={{ backgroundColor: `var(--p-${pool.kind}, var(--accent))` }}
                              />
                              <h3 className="font-[family-name:var(--font-display)] text-base font-bold text-[var(--ink)]">
                                {pool.displayName}
                              </h3>
                              {pool.isLiveSynced && (
                                <span className="rounded bg-[var(--ok-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ok)]">
                                  LIVE SYNC
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                              {pool.keyCount} {isEn ? 'keys' : 'kunci'} ·{' '}
                              {pool.totalCap > 0
                                ? `${pool.totalCap.toLocaleString('id-ID')} cap`
                                : 'No fixed cap'}
                            </p>
                          </div>

                          <div className="text-right">
                            <div className="text-sm font-bold tabular-nums text-[var(--ink)]">
                              {usedDaily.toLocaleString('id-ID')} calls
                            </div>
                            {(pool.totalTokenCap || 0) > 0 && (
                              <div className="text-[11px] font-semibold tabular-nums text-[var(--ink-muted)]">
                                {formatExactTokens(pool.totalTokensUsed || 0, unitName)} /{' '}
                                {formatExactTokens(pool.totalTokenCap || 0, unitName)} ({poolTokenPct}%)
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="mt-2 space-y-2.5">
                          {visibleKeys.length === 0 ? (
                            <p className="py-2 text-xs text-[var(--ink-muted)]">
                              {isEn ? `No keys with status "${statusFilter}".` : `Tidak ada kunci berstatus "${statusFilter}".`}
                            </p>
                          ) : (
                            visibleKeys.map((k, idx) => {
                              const bindingPct =
                                typeof k.bindingPercent === 'number'
                                  ? k.bindingPercent
                                  : Math.max(k.percent || 0, k.tokenPercent || 0);
                              const bindingIsToken =
                                k.bindingMetric === 'tokens' ||
                                (!k.bindingMetric && (k.tokenPercent || 0) > (k.percent || 0));
                              const displayedPct = Math.min(
                                100,
                                bindingIsToken ? (k.tokenPercent || 0) : bindingPct,
                              );
                              const barColor =
                                k.status === 'capped' || displayedPct >= 100
                                  ? 'bg-[var(--stop)]'
                                  : k.status === 'warning' || displayedPct >= 80
                                    ? 'bg-[var(--warn)]'
                                    : 'bg-[var(--ok)]';
                              const statusLabel = k.cooldownAlasan
                                ? formatCooldownBadge(k.cooldownAlasan, k.cooldownSampai)
                                : k.status === 'capped'
                                  ? 'Capped'
                                  : k.status === 'warning'
                                    ? 'Waspada'
                                    : 'Optimal';
                              const suffix = String(k.suffix || '????').startsWith('...')
                                ? k.suffix
                                : `...${k.suffix || '????'}`;

                              return (
                                <motion.div
                                  key={`${pool.kind}-${suffix}-${idx}`}
                                  layout
                                  initial={{ opacity: 0, y: 8 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{ duration: 0.2, delay: Math.min(idx, 5) * 0.025 }}
                                  className="rounded-lg bg-[var(--surface)] px-3 py-2.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <div className="flex items-center gap-2">
                                      <code className="font-bold text-[var(--ink)]">
                                        {suffix}
                                      </code>
                                      <span
                                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                          k.status === 'capped'
                                            ? 'bg-[var(--stop-soft)] text-[var(--stop)]'
                                            : k.status === 'warning'
                                              ? 'bg-[var(--warn-soft)] text-[var(--warn)]'
                                              : 'bg-[var(--ok-soft)] text-[var(--ok)]'
                                        }`}
                                      >
                                        {statusLabel}
                                      </span>
                                    </div>
                                    <span className="text-[11px] font-semibold tabular-nums text-[var(--ink-muted)]">
                                      {(k.cap || 0) > 0
                                        ? `${(k.used || 0).toLocaleString('id-ID')} / ${(k.cap || 0).toLocaleString('id-ID')} req (${k.percent || 0}%)`
                                        : isEn
                                          ? `${(k.used || 0).toLocaleString('id-ID')} req · Upstream limit unknown`
                                          : `${(k.used || 0).toLocaleString('id-ID')} req · Batas upstream belum diketahui`}
                                    </span>
                                  </div>

                                  <div
                                    className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-sunken)]"
                                    role="progressbar"
                                    aria-valuenow={displayedPct}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                  >
                                    <motion.div
                                      initial={{ width: 0 }}
                                      animate={{ width: `${displayedPct}%` }}
                                      transition={{ type: 'spring', stiffness: 120, damping: 20 }}
                                      className={`h-full rounded-full ${barColor}`}
                                    />
                                  </div>

                                  {(k.tokenCap || 0) > 0 && (
                                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--ink-muted)] tabular-nums">
                                      <span>{k.satuanToken === 'neuron' ? 'Neuron' : 'Token'}</span>
                                      <span>
                                        {(k.tokensUsed || 0).toLocaleString('id-ID')} /{' '}
                                        {(k.tokenCap || 0).toLocaleString('id-ID')} ({k.tokenPercent || 0}%)
                                      </span>
                                    </div>
                                  )}
                                </motion.div>
                              );
                            })
                          )}
                        </div>
                      </div>

                      {keys.length > 4 && (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.98 }}
                          aria-expanded={isExpanded}
                          onClick={() =>
                            setExpandedPools((prev) => ({ ...prev, [pool.kind]: !isExpanded }))
                          }
                          className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--surface)] text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)]"
                        >
                          <span>
                            {isExpanded
                              ? isEn
                                ? 'Collapse keys'
                                : 'Ringkas daftar kunci'
                              : isEn
                                ? `Show all ${keys.length} keys`
                                : `Lihat semua ${keys.length} kunci`}
                          </span>
                          <ChevronFlipIcon
                            className={`h-3.5 w-3.5 transition-transform duration-200 ${
                              isExpanded ? 'scale-y-[-1]' : ''
                            }`}
                          />
                        </motion.button>
                      )}
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </motion.div>
          )}
        </section>
      </ScrollReveal>

      {/* Upstream Quota Summary + Web Search */}
      <ScrollReveal direction="up" delay={0.08}>
        <section className="rounded-2xl bg-[var(--surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
            <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--ink)]">
              {t('dash.upstream.title')}
            </h2>
            <span className="text-xs font-bold text-[var(--ink-muted)]">
              {cappedKeys > 0
                ? `${cappedKeys} ${isEn ? 'keys capped' : 'kunci habis'}`
                : isEn
                  ? 'All pools healthy'
                  : 'Semua pool normal'}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <motion.div whileHover={{ y: -3 }} transition={SPRING_TACTILE} className="rounded-xl bg-[var(--bg)] p-3.5">
              <div className="text-xs font-semibold text-[var(--ink-muted)]">
                {t('dash.upstream.totalCap')}
              </div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[var(--ink)]">
                {(stats.summary?.totalCallsToday ?? stats.summary?.totalCallsPeriod ?? 0).toLocaleString(
                  'id-ID',
                )}
              </div>
            </motion.div>

            <motion.div whileHover={{ y: -3 }} transition={SPRING_TACTILE} className="rounded-xl bg-[var(--bg)] p-3.5">
              <div className="text-xs font-semibold text-[var(--ink-muted)]">
                {t('dash.upstream.usedToday')}
              </div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[var(--ink)]">
                {formatExactTokens(
                  stats.summary?.totalTokensToday ?? stats.summary?.totalTokensPeriod ?? 0,
                )}
              </div>
            </motion.div>

            <motion.div whileHover={{ y: -3 }} transition={SPRING_TACTILE} className="rounded-xl bg-[var(--bg)] p-3.5">
              <div className="text-xs font-semibold text-[var(--ink-muted)]">
                {t('dash.upstream.keysConnected')}
              </div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[var(--ink)]">
                {totalAllKeys} {isEn ? 'keys' : 'kunci'}
              </div>
            </motion.div>

            <motion.div whileHover={{ y: -3 }} transition={SPRING_TACTILE} className="rounded-xl bg-[var(--bg)] p-3.5">
              <div className="text-xs font-semibold text-[var(--ink-muted)]">
                {t('dash.upstream.waSessions')}
              </div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[var(--ink)]">
                {waMonthly
                  ? `${waMonthly.used.toLocaleString('id-ID')} / ${waMonthly.limit.toLocaleString('id-ID')}`
                  : '0 / 1.000'}
              </div>
              {waMonthly && (
                <div className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                  {waMonthly.remaining.toLocaleString('id-ID')} sisa ({waMonthly.monthLabel})
                </div>
              )}
            </motion.div>
          </div>

          {/* Web Search Engine Status */}
          <div className="mt-4 rounded-xl bg-[var(--bg)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--ink)]">Web Search Relay</h3>
                <p className="text-xs text-[var(--ink-muted)]">
                  {ws?.note ||
                    (isEn
                      ? 'Unlimited public backup engines active (Bing RSS/HTML, Google News, Wikipedia, HN).'
                      : 'Pencarian internet memakai mesin gratis tanpa kuota (Bing RSS/HTML, Google News, media ID, Wikipedia, HN).')}
                </p>
              </div>
              <span className="rounded-md bg-[var(--ok-soft)] px-2.5 py-1 text-xs font-bold text-[var(--ok)] tabular-nums">
                {ws?.unlimited ? (isEn ? 'UNLIMITED' : 'BEBAS KUOTA') : `${ws?.usedToday ?? 0}/${ws?.capTotal ?? 0}`}
              </span>
            </div>
          </div>
        </section>
      </ScrollReveal>
    </div>
  );
}
