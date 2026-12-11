'use client';

import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import {
  ScrollReveal,
  SPRING_BOUNCY,
  SPRING_TACTILE,
} from '@/components/motion/MotionPrimitives';
import type { StatsResponse } from '@/types/dashboard';
import { RelaySimulator } from '@/components/landing/RelaySimulator';
import { useI18n } from '@/lib/i18n';

interface ModelMatrixPanelProps {
  stats: StatsResponse;
}

const KNOWN_PROVIDERS = [
  'localai',
  'opencode',
  'cloudflare',
  'groq',
  'dreamprompting',
  'openrouter',
  'gemini',
  'dahl',
  'nvidia',
  'xkiro',
];

function modelUsageId(value: string): string {
  const parts = String(value || '')
    .split('#')[0]
    .trim()
    .toLowerCase()
    .split('/');
  const idx = parts.findIndex((p) => KNOWN_PROVIDERS.includes(p));
  return idx >= 0 ? parts.slice(idx).join('/') : '';
}

export function ModelMatrixPanel({ stats }: ModelMatrixPanelProps) {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';

  const orderedCatalog = useMemo(() => {
    const catalog = stats.modelCatalog || [];
    const recent = stats.recentModels || [];
    const active = stats.activeModel || null;
    const breakdown = stats.modelsBreakdown || [];

    const mruKeys: string[] = [];
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('freeaibot_mru_models_stack');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) mruKeys.push(...parsed);
        }
      } catch {}
    }

    const pushFront = (k: string) => {
      if (!k) return;
      const idx = mruKeys.findIndex((x) => x.toLowerCase() === k.toLowerCase());
      if (idx !== -1) mruKeys.splice(idx, 1);
      mruKeys.unshift(k);
    };

    for (let i = recent.length - 1; i >= 0; i--) pushFront(recent[i]);
    if (active) pushFront(active);
    breakdown.forEach((b) => {
      if (b.name && (b.count || 0) > 0 && !mruKeys.some((x) => x.toLowerCase() === b.name.toLowerCase())) {
        mruKeys.push(b.name);
      }
    });

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('freeaibot_mru_models_stack', JSON.stringify(mruKeys));
      } catch {}
    }

    const used = new Set<number>();
    const out = [];
    for (const k of mruKeys) {
      const targetId = modelUsageId(k);
      const found = catalog.findIndex(
        (c, i) => !used.has(i) && c.id.toLowerCase() === targetId,
      );
      if (found !== -1) {
        used.add(found);
        out.push(catalog[found]);
      }
    }
    catalog.forEach((c, i) => {
      if (!used.has(i)) out.push(c);
    });
    return out;
  }, [stats]);

  const breakdown = stats.modelsBreakdown || [];
  const mc = stats.mediaCounts || {};
  const activeUsageId = stats.activeModel ? modelUsageId(stats.activeModel) : '';

  const getCount = (id: string) =>
    breakdown.reduce(
      (sum, row) => sum + (modelUsageId(row.name) === id.toLowerCase() ? Number(row.count) || 0 : 0),
      0,
    );

  const mediaEntries = [
    { key: 'text', labelId: 'Teks', labelEn: 'Text', val: mc.text || 0 },
    { key: 'voice', labelId: 'Voice Note', labelEn: 'Voice Note', val: mc.voice || 0 },
    { key: 'image', labelId: 'Gambar', labelEn: 'Image', val: mc.image || 0 },
    { key: 'sticker', labelId: 'Stiker', labelEn: 'Sticker', val: mc.sticker || 0 },
    { key: 'document', labelId: 'Dokumen', labelEn: 'Document', val: mc.document || 0 },
    { key: 'video', labelId: 'Video', labelEn: 'Video', val: mc.video || 0 },
  ];

  return (
    <div className="space-y-6">
      <ScrollReveal direction="up">
        <section className="rounded-2xl bg-[var(--surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--ink)]">
                {t('dash.matrix.title')} ({stats.rangeLabel})
              </h2>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                {isEn
                  ? 'Configured models sorted dynamically by most recent runtime execution.'
                  : 'Daftar model terkonfigurasi, diurutkan dinamis sesuai eksekusi terbaru (MRU).'}
              </p>
            </div>
            <span className="rounded-md bg-[var(--bg)] px-3 py-1.5 text-xs font-bold text-[var(--ink)] tabular-nums">
              {orderedCatalog.length} models
            </span>
          </div>

          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {orderedCatalog.map((item, idx) => {
              const count = getCount(item.id);
              const isActive = Boolean(activeUsageId) && item.id.toLowerCase() === activeUsageId;
              return (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, y: 18, scale: 0.97 }}
                  whileInView={{ opacity: 1, y: 0, scale: 1 }}
                  viewport={{ once: true, amount: 0.12 }}
                  whileHover={{ y: -4 }}
                  transition={{
                    type: 'spring',
                    stiffness: 200,
                    damping: 22,
                    delay: Math.min(idx, 8) * 0.035,
                  }}
                  data-provider={item.provider}
                  className={`flex flex-col justify-between rounded-xl p-4 ${
                    isActive
                      ? 'bg-[var(--bg)] ring-1 ring-[var(--accent)]'
                      : 'bg-[var(--bg)]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold tabular-nums text-[var(--ink-muted)]">
                          #{idx + 1}
                        </span>
                        {isActive && (
                          <span className="rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-ink)]">
                            AKTIF TERBARU
                          </span>
                        )}
                      </div>
                      <span
                        className="rounded px-2 py-0.5 text-[11px] font-bold text-[var(--ink)]"
                        style={{
                          borderLeft: `3px solid var(--p-${item.provider}, var(--accent))`,
                          backgroundColor: 'var(--surface)',
                        }}
                      >
                        {item.provider}
                      </span>
                    </div>

                    <div className="mt-2 break-all text-xs font-bold text-[var(--ink)]">
                      <code>{item.model}</code>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {item.capabilities.map((cap) => (
                        <span
                          key={cap}
                          className="rounded bg-[var(--surface-sunken)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-muted)]"
                        >
                          {cap}
                        </span>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-[var(--ink-muted)]">{item.desc}</p>
                  </div>

                  <div className="mt-3 flex items-center justify-between pt-2 text-xs">
                    <span className="text-[var(--ink-muted)]">
                      {isEn ? 'Executions' : 'Total Eksekusi'}
                    </span>
                    <span className="font-bold tabular-nums text-[var(--ink)]">
                      {count.toLocaleString('id-ID')}x
                    </span>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </section>
      </ScrollReveal>

      {/* Media Counts */}
      <ScrollReveal direction="up" delay={0.06}>
        <section className="rounded-2xl bg-[var(--surface)] p-5">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--ink)]">
            {t('dash.media.title')} ({stats.rangeLabel})
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {mediaEntries.map((m, idx) => (
              <motion.div
                key={m.key}
                initial={{ opacity: 0, y: 16, scale: 0.94 }}
                whileInView={{ opacity: 1, y: 0, scale: 1 }}
                viewport={{ once: true, amount: 0.2 }}
                whileHover={{ y: -4, scale: 1.03 }}
                transition={{
                  ...SPRING_BOUNCY,
                  delay: idx * 0.04,
                }}
                className="rounded-xl bg-[var(--bg)] p-3.5"
              >
                <div className="text-xl font-bold tabular-nums text-[var(--ink)]">
                  {m.val.toLocaleString('id-ID')}
                </div>
                <div className="mt-1 text-xs font-semibold text-[var(--ink-muted)]">
                  {isEn ? m.labelEn : m.labelId}
                </div>
              </motion.div>
            ))}
          </div>
        </section>
      </ScrollReveal>

      {/* Interactive Rust WASM Failover Simulator for Switchboard Operators */}
      <ScrollReveal direction="up" delay={0.08}>
        <motion.div transition={SPRING_TACTILE}>
          <RelaySimulator />
        </motion.div>
      </ScrollReveal>
    </div>
  );
}
