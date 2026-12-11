'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import type { VpsSnapshotView } from '@/types/dashboard';
import { useI18n } from '@/lib/i18n';

interface VpsControlDeckProps {
  kind: 'baileys' | 'localai';
  token: string;
  refreshSignal: number;
  onAuthLost: () => void;
}

const RELEASE_FALLBACK_URL =
  'https://github.com/Raflyf/chat-bot/releases/tag/baileys-backup-latest';

function formatCompactDuration(secs: number, isEn: boolean): string {
  const s = Math.max(0, Math.floor(secs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return isEn ? `${h}h ${m}m ${rem}s` : `${h}j ${m}m ${rem}d`;
  if (m > 0) return isEn ? `${m}m ${rem}s` : `${m}m ${rem}d`;
  return isEn ? `${rem}s` : `${rem}d`;
}

function formatKbAsMb(kb: number): string {
  if (!kb || kb <= 0) return '0 MB';
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function VpsControlDeck({
  kind,
  token,
  refreshSignal,
  onAuthLost,
}: VpsControlDeckProps) {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';
  const isAi = kind === 'localai';

  const [snapshot, setSnapshot] = useState<VpsSnapshotView | null>(null);
  const [receivedAtMs, setReceivedAtMs] = useState<number>(0);
  const [nowSecOffset, setNowSecOffset] = useState<number>(0);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'warn' | 'error'; msg: string } | null>(
    null,
  );
  const [inFlight, setInFlight] = useState<string | null>(null);

  const fastPollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoPingBusyRef = useRef(false);

  const endpointGet = isAi ? '/api/baileys-backup?target=ai' : '/api/baileys-backup';

  const fetchSnapshot = useCallback(
    async (showErr = false) => {
      if (!token) return;
      try {
        const res = await fetch(endpointGet, {
          method: 'GET',
          headers: { 'x-admin-token': token, Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (res.status === 401) {
          onAuthLost();
          return;
        }
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          data?: VpsSnapshotView;
          error?: string;
        } | null;
        if (res.ok && json?.data) {
          setSnapshot(json.data);
          setReceivedAtMs(Date.now());
          setNowSecOffset(0);
        } else if (res.ok && json && !json.data && isAi && 'vpsState' in (json as object)) {
          setSnapshot(json as unknown as VpsSnapshotView);
          setReceivedAtMs(Date.now());
          setNowSecOffset(0);
        } else if (showErr && json?.error) {
          setFeedback({ kind: 'error', msg: json.error });
        }
      } catch {
        if (showErr) {
          setFeedback({
            kind: 'error',
            msg: isAi ? t('dash.ai2.fetchErr') : isEn ? 'Failed to load VPS status.' : 'Gagal memuat status VPS.',
          });
        }
      }
    },
    [endpointGet, isAi, isEn, onAuthLost, t, token],
  );

  useEffect(() => {
    fetchSnapshot(false);
  }, [fetchSnapshot, refreshSignal]);

  // 1s clock ticker relative to snapshot timestamp
  useEffect(() => {
    if (!snapshot || !receivedAtMs) return;
    const id = setInterval(() => {
      if (!document.hidden) {
        setNowSecOffset(Math.max(0, Math.floor((Date.now() - receivedAtMs) / 1000)));
      }
    }, 1000);
    return () => clearInterval(id);
  }, [snapshot, receivedAtMs]);

  useEffect(() => {
    return () => {
      if (fastPollRef.current) clearTimeout(fastPollRef.current);
    };
  }, []);

  const scheduleFastPoll = useCallback(() => {
    if (fastPollRef.current) clearTimeout(fastPollRef.current);
    let remaining = 6;
    const tick = async () => {
      if (remaining <= 0) return;
      remaining -= 1;
      await fetchSnapshot(false);
      if (remaining > 0) {
        fastPollRef.current = setTimeout(tick, 4500);
      }
    };
    fastPollRef.current = setTimeout(tick, 3500);
  }, [fetchSnapshot]);

  const postAction = useCallback(
    async (action: string, extra: Record<string, unknown> = {}) => {
      if (!token) return;
      setInFlight(action);
      try {
        const res = await fetch('/api/baileys-backup', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-admin-token': token,
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(isAi ? { target: 'ai', action, ...extra } : { action, ...extra }),
        });
        if (res.status === 401) {
          onAuthLost();
          return;
        }
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          status?: string;
          message?: string;
          error?: string;
          data?: VpsSnapshotView;
          autoTriggeredResume?: boolean;
        } | null;

        if (json?.data) {
          setSnapshot(json.data);
          setReceivedAtMs(Date.now());
          setNowSecOffset(0);
        }
        if (res.ok && json?.ok) {
          if (json.message) setFeedback({ kind: 'ok', msg: json.message });
          if (
            action === 'resume' ||
            json.status === 'resuming' ||
            json.status === 'accepted' ||
            json.autoTriggeredResume
          ) {
            scheduleFastPoll();
          }
        } else {
          setFeedback({
            kind: res.status === 409 ? 'warn' : 'error',
            msg: json?.message || json?.error || (isEn ? 'Action failed.' : 'Aksi gagal dijalankan.'),
          });
        }
      } catch {
        setFeedback({
          kind: 'error',
          msg: isEn ? 'Network error calling VPS control.' : 'Gagal menghubungi server kontrol VPS.',
        });
      } finally {
        setInFlight(null);
      }
    },
    [isAi, isEn, onAuthLost, scheduleFastPoll, token],
  );

  // Auto-ping timer when browser tab is open & VPS running & keepalive enabled
  useEffect(() => {
    if (!snapshot || !snapshot.keepalive?.enabled || snapshot.vpsAvailability !== 'running') {
      return;
    }
    const timer = setInterval(async () => {
      if (document.hidden || autoPingBusyRef.current) return;
      const ka = snapshot.keepalive;
      if (!ka || !ka.enabled) return;
      const nowEpoch = snapshot.serverTimeEpoch + Math.max(0, Math.floor((Date.now() - receivedAtMs) / 1000));
      const due =
        typeof ka.nextPingInSecs === 'number'
          ? nowEpoch >= snapshot.serverTimeEpoch + ka.nextPingInSecs
          : !ka.lastPingAt || nowEpoch - ka.lastPingAt >= (ka.intervalSecs || 600);
      if (!due) return;

      autoPingBusyRef.current = true;
      try {
        await postAction('keepalive', { auto: true });
      } finally {
        autoPingBusyRef.current = false;
      }
    }, 30_000);
    return () => clearInterval(timer);
  }, [snapshot, receivedAtMs, postAction]);

  const ka = snapshot?.keepalive;
  const isRunning = snapshot?.vpsAvailability === 'running';
  const vpsStateText = (snapshot?.vpsState || 'LOADING').toUpperCase();
  const availColor =
    snapshot?.vpsAvailability === 'running'
      ? 'text-[var(--ok)]'
      : snapshot?.vpsAvailability === 'down'
        ? 'text-[var(--warn)]'
        : snapshot?.vpsAvailability === 'transient'
          ? 'text-[var(--accent)]'
          : 'text-[var(--ink-muted)]';

  const nextPingSecs =
    ka && typeof ka.nextPingInSecs === 'number'
      ? Math.max(0, ka.nextPingInSecs - nowSecOffset)
      : null;

  const idlePct =
    ka && ka.idleWindowSecs > 0 && typeof ka.idleElapsedSecs === 'number'
      ? Math.min(100, Math.round(((ka.idleElapsedSecs + nowSecOffset) / ka.idleWindowSecs) * 100))
      : 0;

  return (
    <section
      aria-labelledby={`${kind}-deck-title`}
      className="rounded-xl bg-[var(--surface)] p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4">
        <div>
          <h2
            id={`${kind}-deck-title`}
            className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-[var(--ink)]"
          >
            {isAi ? t('dash.ai2.title') : t('dash.bb.title')}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
            {isAi ? t('dash.ai2.subtitle') : t('dash.bb.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!isAi ? (
            <>
              <span
                className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${
                  snapshot?.failoverActiveNow
                    ? 'bg-[var(--warn-soft)] text-[var(--warn)]'
                    : snapshot?.desktopOnline
                      ? 'bg-[var(--ok-soft)] text-[var(--ok)]'
                      : 'bg-[var(--surface-sunken)] text-[var(--ink-muted)]'
                }`}
              >
                {snapshot?.failoverActiveNow
                  ? isEn
                    ? 'BACKUP ACTIVE'
                    : 'CADANGAN AKTIF'
                  : snapshot?.desktopOnline
                    ? isEn
                      ? 'PASSIVE STANDBY'
                      : 'STANDBY PASIF'
                    : isEn
                      ? 'CLOUD MONITOR'
                      : 'MODE CLOUD'}
              </span>
              <span
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                  snapshot?.desktopOnline
                    ? 'bg-[var(--ok-soft)] text-[var(--ok)]'
                    : 'bg-[var(--surface-sunken)] text-[var(--ink-muted)]'
                }`}
              >
                {snapshot?.desktopOnline
                  ? isEn
                    ? 'Laptop Online'
                    : 'Laptop Online'
                  : isEn
                    ? 'Laptop Offline'
                    : 'Laptop Offline'}
              </span>
            </>
          ) : (
            <>
              <span
                className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${
                  snapshot?.useAsPrimary
                    ? 'bg-[var(--ok-soft)] text-[var(--ok)]'
                    : 'bg-[var(--surface-sunken)] text-[var(--ink-muted)]'
                }`}
              >
                {snapshot?.useAsPrimary
                  ? isEn
                    ? 'PRIMARY MODEL (ON)'
                    : 'MODEL UTAMA (ON)'
                  : isEn
                    ? 'FINAL BACKUP (OFF)'
                    : 'BACKUP AKHIR (OFF)'}
              </span>
              <span
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                  snapshot?.aiHealthOk
                    ? 'bg-[var(--ok-soft)] text-[var(--ok)]'
                    : 'bg-[var(--stop-soft)] text-[var(--stop)]'
                }`}
              >
                {snapshot?.aiHealthOk ? `Llama OK (${snapshot.aiHealthLatencyMs ?? 0}ms)` : 'AI Offline'}
              </span>
            </>
          )}
        </div>
      </div>

      {/* 4 Status Readouts */}
      <div className="mt-2 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className="rounded-lg bg-[var(--bg)] p-3">
          <div className="text-xs font-semibold text-[var(--ink-muted)]">
            {isAi ? t('dash.ai2.cardVps') : t('dash.bb.cardVps')}
          </div>
          <div className={`mt-1 text-base font-bold tabular-nums ${availColor}`}>
            {vpsStateText}
          </div>
          <div className="mt-0.5 text-xs text-[var(--ink-muted)]">
            {snapshot?.runtimeRemainingMinutes != null
              ? `Est. ~${snapshot.runtimeRemainingMinutes}m`
              : snapshot?.instaboxConfigured === false
                ? 'InstaBox N/A'
                : snapshot?.machineName || 'InstaBox'}
          </div>
        </div>

        <div className="rounded-lg bg-[var(--bg)] p-3">
          <div className="text-xs font-semibold text-[var(--ink-muted)]">
            {isAi ? t('dash.ai2.cardServer') : t('dash.bb.cardBot')}
          </div>
          <div className="mt-1 text-base font-bold tabular-nums text-[var(--ink)]">
            {isAi
              ? snapshot?.aiHealthOk
                ? 'ONLINE'
                : 'OFFLINE'
              : snapshot?.failoverActiveNow && snapshot?.desktop?.childNodePid
                ? `PID ${snapshot.desktop.childNodePid}`
                : snapshot?.desktopOnline
                  ? 'STANDBY'
                  : 'CLOUD'}
          </div>
          <div className="mt-0.5 truncate text-xs text-[var(--ink-muted)]">
            {isAi
              ? <code>{snapshot?.modelName || 'ternary-bonsai-2-9b'}</code>
              : snapshot?.desktopOnline
                ? isEn
                  ? 'RAM saved'
                  : 'Hemat RAM'
                : isEn
                  ? 'Cloud monitor'
                  : 'Pantau cloud'}
          </div>
        </div>

        <div className="rounded-lg bg-[var(--bg)] p-3">
          <div className="text-xs font-semibold text-[var(--ink-muted)]">
            {isAi ? t('dash.ai2.cardRouting') : t('dash.bb.cardMem')}
          </div>
          <div className="mt-1 text-base font-bold text-[var(--ink)] tabular-nums">
            {isAi
              ? snapshot?.useAsPrimary
                ? 'TIER 1'
                : 'FALLBACK'
              : snapshot?.desktop
                ? formatKbAsMb(snapshot.desktop.appPrivateKb)
                : '0 MB'}
          </div>
          <div className="mt-0.5 text-xs text-[var(--ink-muted)]">
            {isAi
              ? snapshot?.visionEnabled
                ? 'Text + Vision'
                : 'Text chain'
              : snapshot?.desktopOnline && snapshot?.desktop
                ? `Node: ${formatKbAsMb(snapshot.desktop.nodePrivateKb)}`
                : isEn
                  ? 'No local PID'
                  : 'Proses off'}
          </div>
        </div>

        <div className="rounded-lg bg-[var(--bg)] p-3">
          <div className="text-xs font-semibold text-[var(--ink-muted)]">
            {isAi ? t('dash.ai2.cardCtx') : t('dash.bb.cardUptime')}
          </div>
          <div className="mt-1 text-base font-bold text-[var(--ink)] tabular-nums">
            {isAi
              ? `16K (${Math.round((snapshot?.maxContextTokens || 14500) / 1000)}K cap)`
              : snapshot?.desktopOnline && snapshot?.desktop
                ? formatCompactDuration(snapshot.desktop.uptimeSecs + nowSecOffset, isEn)
                : 'Offline'}
          </div>
          <div className="mt-0.5 text-xs text-[var(--ink-muted)]">
            {isAi
              ? `Web ${snapshot?.webChecksCount || 0}x · Ping ${ka?.pingCount || 0}x`
              : `Web ${snapshot?.webChecksCount || 0}x · Failover ${snapshot?.desktop?.failoverCount || 0}x`}
          </div>
        </div>
      </div>

      {/* Controls & Recent Activity Split */}
      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        <div className="space-y-4 rounded-lg bg-[var(--bg)] p-4 lg:col-span-7">
          {isAi && (
            <div className="flex items-center justify-between gap-3 rounded-md bg-[var(--surface)]/65 p-3">
              <div>
                <div className="text-sm font-semibold text-[var(--ink)]">
                  {t('dash.ai2.primaryLabel')}
                </div>
                <p className="text-xs text-[var(--ink-muted)]">
                  {snapshot?.useAsPrimary
                    ? isEn
                      ? 'ON: Used as Tier 1 primary; fails over to cloud automatically.'
                      : 'ON: Dipakai Tier 1 utama, failover otomatis ke cloud bila mati.'
                    : isEn
                      ? 'OFF: Cloud tiers run first; local VPS serves as unlimited backup.'
                      : 'OFF: Cloud dipakai lebih dulu; VPS 2 jadi backup unlimited.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(snapshot?.useAsPrimary)}
                disabled={inFlight !== null || !snapshot}
                onClick={() => postAction('set_primary', { useAsPrimary: !snapshot?.useAsPrimary })}
                className={`min-h-11 shrink-0 rounded-md border px-3 text-xs font-bold transition-colors ${
                  snapshot?.useAsPrimary
                    ? 'border-[var(--ok)] bg-[var(--ok-soft)] text-[var(--ok)]'
                    : 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)]'
                }`}
              >
                {snapshot?.useAsPrimary ? 'ON · UTAMA' : 'OFF · BACKUP'}
              </button>
            </div>
          )}

          {/* Auto-Resume switch */}
          <div className="flex items-center justify-between gap-3 rounded-md bg-[var(--surface)]/65 p-3">
            <div>
              <div className="text-sm font-semibold text-[var(--ink)]">
                {isAi ? t('dash.ai2.autoResumeLabel') : t('dash.bb.autoResumeLabel')}
              </div>
              <p className="text-xs text-[var(--ink-muted)]">
                {snapshot?.autoResumeEnabled
                  ? isEn
                    ? 'Resumes automatically when paused or suspended.'
                    : 'VPS di-resume otomatis saat paused atau suspended.'
                  : isEn
                    ? 'Manual: trigger resume directly via dashboard.'
                    : 'Manual: aktifkan VPS melalui tombol kontrol.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(snapshot?.autoResumeEnabled)}
              disabled={inFlight !== null || !snapshot}
              onClick={() =>
                postAction('set_mode', { autoResumeEnabled: !snapshot?.autoResumeEnabled })
              }
              className={`min-h-11 shrink-0 rounded-md border px-3 text-xs font-bold transition-colors ${
                snapshot?.autoResumeEnabled
                  ? 'border-[var(--ok)] bg-[var(--ok-soft)] text-[var(--ok)]'
                  : 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)]'
              }`}
            >
              {snapshot?.autoResumeEnabled ? 'OTOMATIS' : 'MANUAL'}
            </button>
          </div>

          {/* Keepalive Auto-Ping switch & idle progress */}
          <div className="space-y-2 rounded-md bg-[var(--surface)]/65 p-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                  <span>{isAi ? t('dash.ai2.keepaliveLabel') : t('dash.bb.keepaliveLabel')}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      ka?.enabled
                        ? 'bg-[var(--ok-soft)] text-[var(--ok)]'
                        : 'bg-[var(--warn-soft)] text-[var(--warn)]'
                    }`}
                  >
                    {ka?.enabled
                      ? isEn
                        ? 'Protected'
                        : 'Terjaga'
                      : isEn
                        ? 'Pause risk'
                        : 'Rawan pause'}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-medium text-[var(--ink-muted)] tabular-nums">
                  <span>
                    Next: {nextPingSecs !== null ? formatCompactDuration(nextPingSecs, isEn) : '--'}
                  </span>
                  <span>Pings: {ka?.pingCount ?? 0}</span>
                  <span>Lease: {ka?.activeLease ? 'Active' : 'Idle'}</span>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={Boolean(ka?.enabled)}
                disabled={inFlight !== null || !ka}
                onClick={() => postAction('set_keepalive', { keepaliveEnabled: !ka?.enabled })}
                className={`min-h-11 shrink-0 rounded-md border px-3 text-xs font-bold transition-colors ${
                  ka?.enabled
                    ? 'border-[var(--ok)] bg-[var(--ok-soft)] text-[var(--ok)]'
                    : 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)]'
                }`}
              >
                {ka?.enabled ? 'AKTIF' : 'NONAKTIF'}
              </button>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-sunken)]">
              <div
                className={`h-full transition-[width] duration-300 ${
                  idlePct >= 85 ? 'bg-[var(--stop)]' : idlePct >= 60 ? 'bg-[var(--warn)]' : 'bg-[var(--ok)]'
                }`}
                style={{ width: `${idlePct}%` }}
              />
            </div>
          </div>

          {!isAi && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[var(--surface)]/65 p-3">
              <span className="text-xs font-medium text-[var(--ink-muted)]">
                {t('dash.bb.desktopLabel')}
              </span>
              <a
                href={snapshot?.installerReleaseUrl || RELEASE_FALLBACK_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
              >
                {t('dash.bb.downloadMsi')}
              </a>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={inFlight !== null}
              onClick={() => postAction('keepalive')}
              className="min-h-11 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-sunken)] disabled:opacity-50"
            >
              {inFlight === 'keepalive'
                ? '...'
                : isAi
                  ? t('dash.ai2.btnPing')
                  : t('dash.bb.btnPing')}
            </button>
            <button
              type="button"
              disabled={inFlight !== null || isRunning || !snapshot?.instaboxConfigured}
              onClick={() => postAction('resume')}
              className="min-h-11 rounded-md border border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 text-xs font-bold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] disabled:opacity-45"
            >
              {isRunning
                ? 'VPS RUNNING'
                : inFlight === 'resume'
                  ? '...'
                  : isAi
                    ? t('dash.ai2.btnResume')
                    : t('dash.bb.btnResume')}
            </button>
            <button
              type="button"
              disabled={inFlight !== null}
              onClick={() => postAction('check')}
              className="min-h-11 rounded-md bg-[var(--accent)] px-3.5 text-xs font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {inFlight === 'check'
                ? '...'
                : isAi
                  ? t('dash.ai2.btnCheck')
                  : t('dash.bb.btnCheck')}
            </button>
          </div>

          {feedback && (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              role="status"
              aria-live="polite"
              className={`rounded-md border px-3 py-2 text-xs font-semibold ${
                feedback.kind === 'ok'
                  ? 'border-[var(--ok)] bg-[var(--ok-soft)] text-[var(--ok)]'
                  : feedback.kind === 'warn'
                    ? 'border-[var(--warn)] bg-[var(--warn-soft)] text-[var(--warn)]'
                    : 'border-[var(--stop)] bg-[var(--stop-soft)] text-[var(--stop)]'
              }`}
            >
              {feedback.msg}
            </motion.div>
          )}
        </div>

        {/* Event log feed */}
        <div className="rounded-lg bg-[var(--bg)] p-4 lg:col-span-5">
          <div className="text-xs font-semibold text-[var(--ink-muted)]">
            {t('dash.bb.activityTitle')}
          </div>
          {!snapshot?.recentEvents || snapshot.recentEvents.length === 0 ? (
            <p className="mt-4 text-xs text-[var(--ink-muted)]">
              {isEn ? 'No recent VPS events recorded yet.' : 'Belum ada riwayat aktivitas VPS terbaru.'}
            </p>
          ) : (
            <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
              {snapshot.recentEvents.map((ev, i) => {
                const timeStr = new Date(ev.ts * 1000).toLocaleTimeString(
                  isEn ? 'en-US' : 'id-ID',
                  { hour: '2-digit', minute: '2-digit' },
                );
                return (
                  <li
                    key={`${ev.ts}-${i}`}
                    className="rounded bg-[var(--surface)] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-[var(--ink-muted)] tabular-nums">
                      <span className="uppercase">{ev.source}</span>
                      <span>{timeStr}</span>
                    </div>
                    <p className="mt-1 text-[var(--ink)]">{ev.message}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
