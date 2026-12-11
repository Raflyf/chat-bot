'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AnimatedCheckIcon,
  RefreshSpinIcon,
} from '@/components/icons/SwitchboardIcons';
import {
  ScrollReveal,
  SPRING_BOUNCY,
  SPRING_TACTILE,
} from '@/components/motion/MotionPrimitives';
import { useI18n } from '@/lib/i18n';
import {
  exportDatasetCsvWasm,
  filterAndScoreDatasetWasm,
  type DatasetFilterSummary,
} from '@/lib/wasm-relay';
import type { DatasetPairItem } from '@/types/dashboard';

interface DatasetExplorerPanelProps {
  token: string;
  range: string;
  platform: string;
  modelOptions: Array<{ name: string; count: number }>;
  refreshSignal: number;
  onAuthLost: () => void;
}

type ScopeFilter = 'all' | 'private' | 'group';

function buildDatasetQuery(params: {
  format: 'json' | 'jsonl';
  q: string;
  range: string;
  platform: string;
  scope: ScopeFilter;
  model: string;
  limit: number;
}): string {
  const qs = new URLSearchParams();
  qs.set('format', params.format);
  if (params.q.trim()) qs.set('q', params.q.trim());
  qs.set('range', params.range || '7d');
  qs.set('platform', params.platform || 'all');
  qs.set('scope', params.scope);
  if (params.model !== 'all') qs.set('model', params.model);
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) qs.set('tz', tz);
  } catch {}
  qs.set('limit', String(params.limit));
  return qs.toString();
}

export function DatasetExplorerPanel({
  token,
  range,
  platform,
  modelOptions,
  refreshSignal,
  onAuthLost,
}: DatasetExplorerPanelProps) {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [scope, setScope] = useState<ScopeFilter>('all');
  const [modelFilter, setModelFilter] = useState('all');
  const [pairs, setPairs] = useState<DatasetPairItem[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [wasmSummary, setWasmSummary] = useState<DatasetFilterSummary | null>(null);
  const [selectedPair, setSelectedPair] = useState<DatasetPairItem | null>(null);
  const [copiedField, setCopiedField] = useState<'prompt' | 'reply' | null>(null);
  const [downloadingType, setDownloadingType] = useState<'csv' | 'jsonl' | null>(null);

  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const hasLoadedRef = useRef<boolean>(false);
  const lastFilterKeyRef = useRef<string>('');
  const lastDigestRef = useRef<string>('');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [query]);

  const fetchDataset = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!token) return;
      const filterKey = `${debouncedQuery}|${range}|${platform}|${scope}|${modelFilter}`;
      const isSameFilter = lastFilterKeyRef.current === filterKey;
      const runSilent = Boolean(opts?.silent) || (hasLoadedRef.current && isSameFilter);

      if (runSilent) {
        setIsRefreshing(true);
      } else if (!hasLoadedRef.current) {
        setLoading(true);
      } else {
        setIsRefreshing(true);
      }
      setErrorMsg('');

      try {
        const qs = buildDatasetQuery({
          format: 'json',
          q: debouncedQuery,
          range,
          platform,
          scope,
          model: modelFilter,
          limit: 300,
        });
        const res = await fetch(`/api/dataset?${qs}`, {
          headers: { 'x-admin-token': token },
          cache: 'no-store',
        });
        if (res.status === 401 || res.status === 403) {
          onAuthLost();
          return;
        }
        const data = await res.json();
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || `HTTP ${res.status}`);
        }
        const nextPairs: DatasetPairItem[] = Array.isArray(data.pairs) ? data.pairs : [];
        const nextTotal = Number(data.totalCount || 0);
        const digest = `${filterKey}#${nextTotal}#${nextPairs
          .slice(0, 60)
          .map((p) => `${p.id}:${p.totalTokens}:${p.botReply?.length || 0}`)
          .join(',')}`;

        lastFilterKeyRef.current = filterKey;
        hasLoadedRef.current = true;
        if (digest !== lastDigestRef.current) {
          lastDigestRef.current = digest;
          setPairs(nextPairs);
          setTotalCount(nextTotal);
        }
      } catch (err) {
        if (!runSilent) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : isEn
                ? 'Failed to fetch conversation dataset.'
                : 'Gagal memuat dataset percakapan.',
          );
        }
      } finally {
        setLoading(false);
        setIsRefreshing(false);
      }
    },
    [debouncedQuery, isEn, modelFilter, onAuthLost, platform, range, scope, token],
  );

  useEffect(() => {
    void fetchDataset({ silent: hasLoadedRef.current });
  }, [fetchDataset, refreshSignal]);

  useEffect(() => {
    let active = true;
    void filterAndScoreDatasetWasm(pairs, query).then((summary) => {
      if (active) setWasmSummary(summary);
    });
    return () => {
      active = false;
    };
  }, [pairs, query]);

  const displayedPairs = useMemo(() => {
    if (!wasmSummary || !query.trim()) return pairs;
    const matched = new Set(wasmSummary.matchedIds);
    return pairs.filter((item) => matched.has(item.id));
  }, [pairs, query, wasmSummary]);

  useEffect(() => {
    if (!selectedPair) return;
    const focusTimer = window.setTimeout(() => closeBtnRef.current?.focus(), 100);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setSelectedPair(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [selectedPair]);

  const handleCopy = async (kind: 'prompt' | 'reply', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(kind);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === kind ? null : prev));
      }, 1500);
    } catch {}
  };

  const handleDownloadCsv = async () => {
    if (!displayedPairs.length || downloadingType) return;
    setDownloadingType('csv');
    try {
      const csv = await exportDatasetCsvWasm(displayedPairs);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `freeaibot-dataset-${range}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingType(null);
    }
  };

  const handleDownloadJsonl = async () => {
    if (!token || downloadingType) return;
    setDownloadingType('jsonl');
    try {
      const qs = buildDatasetQuery({
        format: 'jsonl',
        q: debouncedQuery,
        range,
        platform,
        scope,
        model: modelFilter,
        limit: 3000,
      });
      const res = await fetch(`/api/dataset?${qs}`, {
        headers: { 'x-admin-token': token },
        cache: 'no-store',
      });
      if (res.status === 401 || res.status === 403) {
        onAuthLost();
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `freeaibot-dataset-${range}-${new Date().toISOString().slice(0, 10)}.jsonl`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to export JSONL.'
            : 'Gagal mengekspor JSONL.',
      );
    } finally {
      setDownloadingType(null);
    }
  };

  return (
    <div className="space-y-4">
      <ScrollReveal direction="up">
        <section className="rounded-2xl bg-[var(--surface)] p-4 sm:p-5">
          <div className="flex flex-col gap-3 pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-[var(--ink)]">
                {t('dash.dataset.title')}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
                {t('dash.dataset.desc')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.96 }}
                transition={SPRING_TACTILE}
                onClick={handleDownloadCsv}
                disabled={displayedPairs.length === 0 || downloadingType !== null}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--bg)] px-3.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span>
                  {downloadingType === 'csv'
                    ? isEn
                      ? 'Building CSV...'
                      : 'Menyusun CSV...'
                    : t('dash.dataset.downloadCsv')}
                </span>
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.96 }}
                transition={SPRING_TACTILE}
                onClick={handleDownloadJsonl}
                disabled={downloadingType !== null}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span>
                  {downloadingType === 'jsonl'
                    ? isEn
                      ? 'Exporting JSONL...'
                      : 'Mengekspor JSONL...'
                    : t('dash.dataset.downloadJsonl')}
                </span>
              </motion.button>
            </div>
          </div>

          {/* Search & filters */}
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-6">
              <label htmlFor="dataset-search" className="sr-only">
                {t('dash.dataset.searchPh')}
              </label>
              <input
                id="dataset-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('dash.dataset.searchPh')}
                className="min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              />
            </div>

            <div
              role="group"
              aria-label={isEn ? 'Chat scope filter' : 'Filter cakupan obrolan'}
              className="flex items-center gap-1 rounded-lg bg-[var(--bg)] p-1 md:col-span-3"
            >
              {(
                [
                  { key: 'all', id: 'Semua', en: 'All' },
                  { key: 'private', id: 'Privat', en: 'Private' },
                  { key: 'group', id: 'Grup', en: 'Group' },
                ] as const
              ).map((opt) => {
                const selected = scope === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setScope(opt.key)}
                    className="relative min-h-9 flex-1 rounded-md px-2 text-xs font-semibold"
                  >
                    {selected && (
                      <motion.span
                        layoutId="dataset-scope-pill"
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
                      {isEn ? opt.en : opt.id}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="md:col-span-3">
              <label htmlFor="dataset-model-select" className="sr-only">
                {isEn ? 'Filter by model' : 'Filter berdasarkan model'}
              </label>
              <select
                id="dataset-model-select"
                value={modelFilter}
                onChange={(e) => setModelFilter(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--ink)]"
              >
                <option value="all">{isEn ? 'All models' : 'Semua model'}</option>
                {modelOptions.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name} ({m.count})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Rust WASM telemetry strip */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--surface-sunken)] px-3.5 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${
                    wasmSummary?.engine === 'rust-wasm' ? 'bg-[var(--ok)]' : 'bg-[var(--warn)]'
                  }`}
                />
                {wasmSummary?.engine === 'rust-wasm' ? 'Rust WASM' : 'TS Fallback'}
              </span>
              {wasmSummary && (
                <>
                  <span className="tabular-nums font-medium text-[var(--ink-muted)]">
                    {wasmSummary.computeMicros} us
                  </span>
                  <span className="tabular-nums text-[var(--ink-muted)]">
                    {isEn ? 'Matched' : 'Cocok'}:{' '}
                    <strong className="text-[var(--ink)]">{displayedPairs.length}</strong> / {totalCount}
                  </span>
                  <span className="tabular-nums text-[var(--ink-muted)]">
                    Tokens:{' '}
                    <strong className="text-[var(--ink)]">
                      {wasmSummary.totalTokens.toLocaleString()}
                    </strong>{' '}
                    (avg {wasmSummary.avgTokens})
                  </span>
                  <span className="tabular-nums text-[var(--ink-muted)]">
                    WA {wasmSummary.waCount} · TG {wasmSummary.tgCount} ·{' '}
                    {isEn ? 'Group' : 'Grup'} {wasmSummary.groupCount}
                  </span>
                </>
              )}
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => void fetchDataset({ silent: true })}
              disabled={loading || isRefreshing}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-[var(--bg)] px-2.5 text-[11px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface)] disabled:opacity-50"
            >
              <RefreshSpinIcon className={`h-3.5 w-3.5 ${loading || isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isEn ? 'Reload' : 'Muat ulang'}</span>
            </motion.button>
          </div>

          {/* Body state */}
          <AnimatePresence>
            {errorMsg && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                role="alert"
                className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[var(--stop-soft)] px-4 py-3 text-xs font-semibold text-[var(--stop)]"
              >
                <span>{errorMsg}</span>
                <button
                  type="button"
                  onClick={() => void fetchDataset()}
                  className="rounded bg-[var(--bg)] px-2.5 py-1 font-semibold text-[var(--stop)]"
                >
                  {isEn ? 'Retry' : 'Coba lagi'}
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {loading ? (
            <div className="mt-4 space-y-2.5" aria-busy="true">
              {[1, 2, 3, 4].map((item) => (
                <div
                  key={item}
                  className="h-24 rounded-xl bg-[var(--bg)]/60 opacity-70"
                />
              ))}
            </div>
          ) : displayedPairs.length === 0 ? (
            <div className="mt-6 rounded-xl bg-[var(--bg)] px-4 py-10 text-center text-sm text-[var(--ink-muted)]">
              {t('dash.dataset.empty')}
            </div>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {displayedPairs.map((pair) => {
                const isWa = pair.platform === 'whatsapp';
                return (
                  <li key={pair.id}>
                    <motion.button
                      type="button"
                      whileHover={{ x: 4 }}
                      whileTap={{ scale: 0.99 }}
                      transition={SPRING_TACTILE}
                      onClick={() => setSelectedPair(pair)}
                      className="w-full rounded-xl bg-[var(--bg)] p-3.5 text-left transition-colors duration-150 hover:bg-[var(--surface-sunken)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="rounded px-2 py-0.5 text-[11px] font-bold uppercase"
                            style={{
                              backgroundColor: isWa ? 'var(--carrier-wa)' : 'var(--carrier-tg)',
                              color: isWa ? 'var(--carrier-wa-ink)' : 'var(--carrier-tg-ink)',
                            }}
                          >
                            {pair.platform}
                          </span>
                          <span className="rounded bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-muted)]">
                            {pair.isGroup ? (isEn ? 'Group' : 'Grup') : isEn ? 'Private' : 'Privat'}
                          </span>
                          <code className="text-xs text-[var(--ink-muted)]">
                            {pair.chatIdMasked || pair.chatId}
                          </code>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                          <code className="rounded bg-[var(--surface)] px-2 py-0.5 text-[var(--ink)]">
                            {pair.via || 'unknown'}
                          </code>
                          <span className="tabular-nums font-semibold">
                            {pair.totalTokens.toLocaleString()} tok
                          </span>
                          <span className="tabular-nums">
                            {pair.fullLocalStr || `${pair.dateStr || ''} ${pair.timeStr || ''}`.trim() || pair.createdAt}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2.5 grid grid-cols-1 gap-2 md:grid-cols-2">
                        <div className="rounded-lg bg-[var(--surface)]/80 px-3 py-2">
                          <div className="text-xs font-semibold text-[var(--ink-muted)]">
                            User
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[var(--ink)]">
                            {pair.userPrompt || '-'}
                          </p>
                        </div>
                        <div className="rounded-lg bg-[var(--surface)]/45 px-3 py-2">
                          <div className="text-xs font-semibold text-[var(--ink-muted)]">
                            Assistant
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[var(--ink-muted)]">
                            {pair.botReply || '-'}
                          </p>
                        </div>
                      </div>
                    </motion.button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </ScrollReveal>

      {/* Spring Slide-over Detail Drawer */}
      <AnimatePresence>
        {selectedPair && (
          <motion.div
            key="dataset-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="fixed inset-0 z-50 flex items-center justify-end bg-black/65"
            onClick={() => setSelectedPair(null)}
          >
            <motion.div
              key={`dataset-drawer-${selectedPair.id}`}
              role="dialog"
              aria-modal="true"
              aria-labelledby="dataset-detail-title"
              data-ui="dataset-drawer"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 290, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-full max-w-2xl flex-col bg-[var(--bg)]"
            >
              <div className="flex items-center justify-between gap-3 bg-[var(--surface)] px-5 py-4">
                <div>
                  <h3
                    id="dataset-detail-title"
                    className="font-[family-name:var(--font-display)] text-base font-bold text-[var(--ink)]"
                  >
                    {isEn ? 'Conversation Pair' : 'Detail Percakapan'} #{selectedPair.id}
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                    {selectedPair.platform} · <code>{selectedPair.chatIdMasked || selectedPair.chatId}</code> ·{' '}
                    <code>{selectedPair.via || 'unknown'}</code>
                  </p>
                </div>
                <motion.button
                  ref={closeBtnRef}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => setSelectedPair(null)}
                  className="min-h-10 rounded-lg bg-[var(--bg)] px-3.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)]"
                >
                  {isEn ? 'Close' : 'Tutup'}
                </motion.button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-lg bg-[var(--surface)] p-3">
                    <div className="text-xs font-semibold text-[var(--ink-faint)]">
                      Prompt
                    </div>
                    <div className="mt-1 tabular-nums text-sm font-bold text-[var(--ink)]">
                      {selectedPair.promptTokens.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[var(--surface)] p-3">
                    <div className="text-xs font-semibold text-[var(--ink-faint)]">
                      Completion
                    </div>
                    <div className="mt-1 tabular-nums text-sm font-bold text-[var(--ink)]">
                      {selectedPair.completionTokens.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[var(--surface)] p-3">
                    <div className="text-xs font-semibold text-[var(--ink-faint)]">
                      Context
                    </div>
                    <div className="mt-1 tabular-nums text-sm font-bold text-[var(--ink)]">
                      {selectedPair.contextTokens.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[var(--surface)] p-3">
                    <div className="text-xs font-semibold text-[var(--ink-faint)]">
                      Total
                    </div>
                    <div className="mt-1 tabular-nums text-sm font-bold text-[var(--accent)]">
                      {selectedPair.totalTokens.toLocaleString()}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-[var(--surface)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--ink-muted)]">
                      User Prompt
                    </span>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      onClick={() => void handleCopy('prompt', selectedPair.userPrompt)}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-[var(--bg)] px-2.5 text-[11px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)]"
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        {copiedField === 'prompt' ? (
                          <motion.span
                            key="copied-p"
                            initial={{ opacity: 0, scale: 0.85 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0 }}
                            transition={SPRING_BOUNCY}
                            className="inline-flex items-center gap-1 text-[var(--ok)]"
                          >
                            <AnimatedCheckIcon className="h-3.5 w-3.5" />
                            <span>{isEn ? 'Copied' : 'Disalin'}</span>
                          </motion.span>
                        ) : (
                          <span key="copy-p">{isEn ? 'Copy' : 'Salin'}</span>
                        )}
                      </AnimatePresence>
                    </motion.button>
                  </div>
                  <pre className="mt-2.5 whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-[var(--ink)]">
                    {selectedPair.userPrompt || '-'}
                  </pre>
                </div>

                <div className="rounded-xl bg-[var(--surface)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--ink-muted)]">
                      Bot Reply
                    </span>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      onClick={() => void handleCopy('reply', selectedPair.botReply)}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-[var(--bg)] px-2.5 text-[11px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)]"
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        {copiedField === 'reply' ? (
                          <motion.span
                            key="copied-r"
                            initial={{ opacity: 0, scale: 0.85 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0 }}
                            transition={SPRING_BOUNCY}
                            className="inline-flex items-center gap-1 text-[var(--ok)]"
                          >
                            <AnimatedCheckIcon className="h-3.5 w-3.5" />
                            <span>{isEn ? 'Copied' : 'Disalin'}</span>
                          </motion.span>
                        ) : (
                          <span key="copy-r">{isEn ? 'Copy' : 'Salin'}</span>
                        )}
                      </AnimatePresence>
                    </motion.button>
                  </div>
                  <pre className="mt-2.5 whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-[var(--ink)]">
                    {selectedPair.botReply || '-'}
                  </pre>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
