'use client';

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  simulateRelay,
  type RelayScenarioId,
  type RelaySimulationResult,
} from '@/lib/wasm-relay';
import { useI18n } from '@/lib/i18n';

const SCENARIOS: Array<{ id: RelayScenarioId; i18nKey: string }> = [
  { id: 'text_normal', i18nKey: 'scenario.text_normal' },
  { id: 'tier1_429_cooldown', i18nKey: 'scenario.tier1_429_cooldown' },
  { id: 'vision_image', i18nKey: 'scenario.vision_image' },
  { id: 'pdf_document', i18nKey: 'scenario.pdf_document' },
  { id: 'voice_note_whisper', i18nKey: 'scenario.voice_note_whisper' },
  { id: 'local_primary_on', i18nKey: 'scenario.local_primary_on' },
];

export function RelaySimulator() {
  const { lang, t } = useI18n();
  const [scenario, setScenario] = useState<RelayScenarioId>('text_normal');
  const [staggerMs, setStaggerMs] = useState<number>(400);
  const [result, setResult] = useState<RelaySimulationResult | null>(null);

  useEffect(() => {
    let active = true;
    simulateRelay(scenario, staggerMs, 3000, 4000, scenario === 'local_primary_on').then(
      (out) => {
        if (active) setResult(out);
      },
    );
    return () => {
      active = false;
    };
  }, [scenario, staggerMs]);

  return (
    <div
      className="rounded-xl bg-[var(--surface)] p-4 sm:p-5"
      aria-label={t('hero.relayTitle')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-[var(--ink)] sm:text-xl">
            {t('hero.relayTitle')}
          </h2>
          <p className="text-[13px] text-[var(--ink-muted)]">
            {result
              ? `${result.engine === 'rust-wasm' ? t('hero.relayEngine') : 'TS Relay'} · ${result.computeMicros} us`
              : t('hero.relayEngine')}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="rounded-md bg-[var(--bg)] px-3 py-1.5 text-right">
            <span className="block text-[13px] font-medium text-[var(--ink-muted)]">
              {t('hero.relayLatency')}
            </span>
            <span className="text-sm font-bold tabular-nums text-[var(--accent)]">
              {result ? `${result.simulatedLatencyMs} ms` : '---'}
            </span>
          </div>
          <div className="rounded-md bg-[var(--bg)] px-3 py-1.5 text-right">
            <span className="block text-[13px] font-medium text-[var(--ink-muted)]">
              {t('hero.relayWinner')}
            </span>
            <code className="text-[13px] font-semibold text-[var(--ink)]">
              {result ? result.winner : '...'}
            </code>
          </div>
        </div>
      </div>

      <div data-ui="relay-switchboard">
        {/* Scenario switchboard buttons */}
        <div
          className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3"
          role="group"
          aria-label={t('hero.relayTitle')}
        >
          {SCENARIOS.map((item) => {
            const active = scenario === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setScenario(item.id)}
                aria-pressed={active}
                className={`relative min-h-11 rounded-md px-3 py-2 text-left text-[13px] font-semibold transition-colors duration-150 ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'bg-[var(--bg)] text-[var(--ink)] hover:bg-[var(--surface-sunken)]'
                }`}
              >
                {t(item.i18nKey)}
              </button>
            );
          })}
        </div>

        {/* Stagger slider */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-md bg-[var(--bg)] px-3.5 py-2.5">
          <label
            htmlFor="relay-stagger-range"
            className="text-[13px] font-semibold text-[var(--ink)]"
          >
            Jeda race stagger
          </label>
          <div className="flex flex-1 items-center gap-3 min-w-[160px] max-w-[260px]">
            <input
              id="relay-stagger-range"
              type="range"
              min={200}
              max={1000}
              step={50}
              value={staggerMs}
              onChange={(e) => setStaggerMs(Number(e.target.value))}
              className="w-full accent-[var(--accent)] cursor-pointer"
            />
            <span className="shrink-0 whitespace-nowrap text-right text-[13px] font-bold tabular-nums text-[var(--ink)]">
              {staggerMs} ms
            </span>
          </div>
        </div>

        {/* Live relay blade list */}
        <div className="mt-3.5 space-y-2" aria-live="polite">
          {(result?.hops ?? []).map((hop, idx) => {
            const isWinner = hop.state === 'winner';
            const isCooled = hop.state === 'cooled_down';
            const isLost = hop.state === 'raced_lost';
            const isBypassed = hop.state === 'bypassed';

            const stateLabel = isWinner
              ? lang === 'en'
                ? 'RESOLVED'
                : 'MENJAWAB'
              : isCooled
                ? 'COOLDOWN 429'
                : isLost
                  ? lang === 'en'
                    ? 'OUTPACED'
                    : 'TERLEWATI RACE'
                  : isBypassed
                    ? lang === 'en'
                      ? 'SKIPPED'
                      : 'DILEWATI'
                    : lang === 'en'
                      ? 'STANDBY'
                      : 'SIAGA';

            const barWidthPct = Math.max(24, 100 - idx * 11);

            return (
              <motion.div
                key={`${scenario}-${hop.tier}-${hop.provider}`}
                initial={{ opacity: 0.5, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.22, delay: idx * 0.03 }}
                className={`rounded-lg px-3 py-2.5 transition-colors duration-150 ${
                  isWinner
                    ? 'bg-[var(--ok-soft)]'
                    : isCooled
                      ? 'bg-[var(--stop-soft)]'
                      : isLost
                        ? 'bg-[var(--warn-soft)]'
                        : 'bg-[var(--bg)]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-6 min-w-7 items-center justify-center rounded bg-[var(--surface-sunken)] px-1.5 text-[13px] font-bold tabular-nums text-[var(--ink)]">
                      T{hop.tier}
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[var(--ink)]">
                          {hop.provider}
                        </span>
                        <code className="text-[13px] text-[var(--ink-muted)]">
                          {hop.model}
                        </code>
                      </div>
                      <p className="text-[13px] text-[var(--ink-muted)]">{hop.note}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {hop.endMs > 0 && (
                      <span className="text-[13px] font-semibold tabular-nums text-[var(--ink-muted)]">
                        {hop.endMs} ms
                      </span>
                    )}
                    <span
                      className={`rounded px-2 py-0.5 text-[13px] font-bold ${
                        isWinner
                          ? 'bg-[var(--ok)] text-[var(--accent-ink)]'
                          : isCooled
                            ? 'bg-[var(--stop)] text-[var(--accent-ink)]'
                            : isLost
                              ? 'bg-[var(--warn)] text-[var(--accent-ink)]'
                              : 'bg-[var(--surface-sunken)] text-[var(--ink-muted)]'
                      }`}
                    >
                      {stateLabel}
                    </span>
                  </div>
                </div>

                {/* Six-bar visual motif strip */}
                <div
                  className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-sunken)]"
                  aria-hidden="true"
                >
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ${
                      isWinner
                        ? 'bg-[var(--ok)]'
                        : isCooled
                          ? 'bg-[var(--stop)]'
                          : isLost
                            ? 'bg-[var(--warn)]'
                            : 'bg-[var(--ink-faint)] opacity-35'
                    }`}
                    style={{ width: `${isWinner ? 100 : barWidthPct}%` }}
                  />
                </div>
              </motion.div>
            );
          })}
        </div>

        <p className="mt-3 max-w-[54ch] text-[13px] leading-relaxed text-[var(--ink-muted)]">
          {t('hero.relayNote')}
        </p>
      </div>
    </div>
  );
}
