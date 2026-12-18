'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AnimatedCheckIcon, RefreshSpinIcon } from '@/components/icons/SwitchboardIcons';
import {
  ScrollReveal,
  SPRING_BOUNCY,
  SPRING_TACTILE,
} from '@/components/motion/MotionPrimitives';
import { useI18n } from '@/lib/i18n';
import type {
  Mem0FacetItem,
  Mem0HistoryItem,
  Mem0ListPayload,
  Mem0MemoryItem,
  Mem0OverviewPayload,
  Mem0Transport,
} from '@/types/dashboard';

interface Mem0MemoriesPanelProps {
  token: string;
  refreshSignal: number;
  onAuthLost: () => void;
}

type ScopeType = 'all' | 'user_id' | 'agent_id' | 'run_id';
type SortMode = 'relevance' | 'newest' | 'oldest';
type FormModalState = { mode: 'add' } | { mode: 'edit'; item: Mem0MemoryItem };

type Mem0MutationPayload =
  | {
      action: 'add';
      text: string;
      user_id?: string;
      agent_id?: string;
      run_id?: string;
      metadata?: Record<string, unknown>;
      infer: boolean;
    }
  | { action: 'update'; id: string; text: string };

type SubmitResult = { ok: boolean; error?: string };

interface EntitySuggestions {
  users: string[];
  agents: string[];
  runs: string[];
}

const PAGE_SIZE = 10;

const FIELD_CLASS =
  'min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-55';

const LABEL_CLASS =
  'mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-[var(--ink-faint)]';

function fmtTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in vars ? String(vars[key]) : `{${key}}`,
  );
}

function toTime(iso?: string | null): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
}

function formatDateTime(iso: string | null | undefined, isEn: boolean): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(isEn ? 'en-US' : 'id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

function metadataEntries(meta?: Record<string, unknown> | null): Array<[string, unknown]> {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return [];
  return Object.entries(meta);
}

function eventBadgeClass(event: string): string {
  const e = event.toUpperCase();
  if (e === 'DELETE') return 'bg-[var(--stop-soft)] text-[var(--stop)]';
  if (e === 'UPDATE') return 'bg-[var(--warn-soft)] text-[var(--warn)]';
  return 'bg-[var(--ok-soft)] text-[var(--ok)]';
}

function ScopeChip({
  label,
  value,
  tone = 'accent',
}: {
  label: string;
  value: string;
  tone?: 'accent' | 'cobalt' | 'ok' | 'muted';
}) {
  const toneClass = {
    accent: 'bg-[var(--accent-soft)] text-[var(--accent)]',
    cobalt: 'bg-[var(--cobalt-soft)] text-[var(--cobalt)]',
    ok: 'bg-[var(--ok-soft)] text-[var(--ok)]',
    muted: 'bg-[var(--surface)] text-[var(--ink-muted)]',
  }[tone];
  return (
    <span
      title={`${label}: ${value}`}
      className={`inline-flex max-w-full items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${toneClass}`}
    >
      <span className="opacity-70">{label}</span>
      <span className="max-w-[180px] truncate">{value}</span>
    </span>
  );
}

/* ────────────────────────── Add / Edit Modal ────────────────────────── */

function MemoryFormModal({
  modal,
  suggestions,
  onClose,
  onSubmit,
}: {
  modal: FormModalState;
  suggestions: EntitySuggestions;
  onClose: () => void;
  onSubmit: (payload: Mem0MutationPayload) => Promise<SubmitResult>;
}) {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';
  const isEdit = modal.mode === 'edit';
  const item = modal.mode === 'edit' ? modal.item : null;

  const [text, setText] = useState(item?.memory || '');
  const [userId, setUserId] = useState(item?.user_id || '');
  const [agentId, setAgentId] = useState(item?.agent_id || '');
  const [runId, setRunId] = useState(item?.run_id || '');
  const [metadataText, setMetadataText] = useState(
    metadataEntries(item?.metadata).length > 0 ? JSON.stringify(item?.metadata, null, 2) : '',
  );
  const [infer, setInfer] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const textRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => textRef.current?.focus(), 90);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, submitting]);

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (submitting) return;
    setError('');
    const trimmed = text.trim();
    if (!trimmed) {
      setError(t('dash.mem0.formTextRequired'));
      return;
    }

    if (isEdit && item) {
      setSubmitting(true);
      const res = await onSubmit({ action: 'update', id: item.id, text: trimmed });
      if (!res.ok) {
        setError(res.error || t('dash.mem0.saveError'));
        setSubmitting(false);
      }
      return;
    }

    const cleanUser = userId.trim();
    const cleanAgent = agentId.trim();
    const cleanRun = runId.trim();
    if (!cleanUser && !cleanAgent && !cleanRun) {
      setError(t('dash.mem0.formScopeRequired'));
      return;
    }

    let metadata: Record<string, unknown> | undefined;
    if (metadataText.trim()) {
      try {
        const parsed: unknown = JSON.parse(metadataText);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('not-object');
        }
        metadata = parsed as Record<string, unknown>;
      } catch {
        setError(t('dash.mem0.formMetadataInvalid'));
        return;
      }
    }

    setSubmitting(true);
    const res = await onSubmit({
      action: 'add',
      text: trimmed,
      ...(cleanUser ? { user_id: cleanUser } : {}),
      ...(cleanAgent ? { agent_id: cleanAgent } : {}),
      ...(cleanRun ? { run_id: cleanRun } : {}),
      ...(metadata ? { metadata } : {}),
      infer,
    });
    if (!res.ok) {
      setError(res.error || t('dash.mem0.saveError'));
      setSubmitting(false);
    }
  };

  return (
    <motion.div
      key="mem0-form-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="mem0-form-title"
        initial={{ opacity: 0, y: 26, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 18, scale: 0.97 }}
        transition={SPRING_TACTILE}
        onClick={(ev) => ev.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-2xl bg-[var(--surface)] shadow-[var(--shadow-floating)]"
        data-lenis-prevent
      >
        <form onSubmit={handleSubmit} className="flex max-h-[90vh] flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
            <h3
              id="mem0-form-title"
              className="font-[family-name:var(--font-display)] text-base font-bold text-[var(--ink)]"
            >
              {isEdit ? t('dash.mem0.editTitle') : t('dash.mem0.addTitle')}
            </h3>
            <button
              type="button"
              onClick={() => {
                if (!submitting) onClose();
              }}
              aria-label={isEn ? 'Close dialog' : 'Tutup dialog'}
              className="flex min-h-9 min-w-9 items-center justify-center rounded-md bg-[var(--bg)] text-base font-bold text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-sunken)] hover:text-[var(--ink)]"
            >
              ×
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-5" data-lenis-prevent>
            <div>
              <label htmlFor="mem0-form-text" className={LABEL_CLASS}>
                {t('dash.mem0.formText')}
              </label>
              <textarea
                id="mem0-form-text"
                ref={textRef}
                value={text}
                onChange={(ev) => setText(ev.target.value)}
                rows={4}
                maxLength={8000}
                placeholder={t('dash.mem0.formTextPh')}
                className={`${FIELD_CLASS} min-h-28 resize-y py-2.5 leading-relaxed`}
              />
              <div className="mt-1 text-right text-[10px] tabular-nums text-[var(--ink-faint)]">
                {text.length} / 8000
              </div>
            </div>

            {isEdit && item ? (
              <div className="rounded-xl bg-[var(--bg)] p-3.5">
                <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
                  {t('dash.mem0.formEditScopeNote')}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {item.user_id && <ScopeChip label="user" value={item.user_id} tone="accent" />}
                  {item.agent_id && <ScopeChip label="agent" value={item.agent_id} tone="cobalt" />}
                  {item.run_id && <ScopeChip label="run" value={item.run_id} tone="ok" />}
                  {!item.user_id && !item.agent_id && !item.run_id && (
                    <span className="text-xs text-[var(--ink-faint)]">-</span>
                  )}
                </div>
                {metadataEntries(item.metadata).length > 0 && (
                  <details className="mt-2.5">
                    <summary className="cursor-pointer text-[11px] font-semibold text-[var(--ink-muted)]">
                      {t('dash.mem0.metadata')} ({metadataEntries(item.metadata).length})
                    </summary>
                    <pre className="mt-1.5 max-h-40 overflow-auto rounded-md bg-[var(--surface-sunken)] p-2.5 text-[11px] leading-relaxed text-[var(--ink)]">
                      {JSON.stringify(item.metadata, null, 2)}
                    </pre>
                  </details>
                )}
              </div>
            ) : (
              <>
                <div>
                  <div className={LABEL_CLASS}>{t('dash.mem0.formScopeTitle')}</div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor="mem0-form-user"
                        className="mb-1 block text-xs font-semibold text-[var(--ink-muted)]"
                      >
                        {t('dash.mem0.formUser')}
                      </label>
                      <input
                        id="mem0-form-user"
                        type="text"
                        list="mem0-form-user-list"
                        value={userId}
                        onChange={(ev) => setUserId(ev.target.value)}
                        autoComplete="off"
                        className={FIELD_CLASS}
                      />
                      <datalist id="mem0-form-user-list">
                        {suggestions.users.map((id) => (
                          <option key={id} value={id} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label
                        htmlFor="mem0-form-agent"
                        className="mb-1 block text-xs font-semibold text-[var(--ink-muted)]"
                      >
                        {t('dash.mem0.formAgent')}
                      </label>
                      <input
                        id="mem0-form-agent"
                        type="text"
                        list="mem0-form-agent-list"
                        value={agentId}
                        onChange={(ev) => setAgentId(ev.target.value)}
                        autoComplete="off"
                        className={FIELD_CLASS}
                      />
                      <datalist id="mem0-form-agent-list">
                        {suggestions.agents.map((id) => (
                          <option key={id} value={id} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label
                        htmlFor="mem0-form-run"
                        className="mb-1 block text-xs font-semibold text-[var(--ink-muted)]"
                      >
                        {t('dash.mem0.formRun')}
                      </label>
                      <input
                        id="mem0-form-run"
                        type="text"
                        list="mem0-form-run-list"
                        value={runId}
                        onChange={(ev) => setRunId(ev.target.value)}
                        autoComplete="off"
                        className={FIELD_CLASS}
                      />
                      <datalist id="mem0-form-run-list">
                        {suggestions.runs.map((id) => (
                          <option key={id} value={id} />
                        ))}
                      </datalist>
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="mem0-form-metadata" className={LABEL_CLASS}>
                    {t('dash.mem0.formMetadata')}
                  </label>
                  <textarea
                    id="mem0-form-metadata"
                    value={metadataText}
                    onChange={(ev) => setMetadataText(ev.target.value)}
                    rows={2}
                    spellCheck={false}
                    placeholder={t('dash.mem0.formMetadataPh')}
                    className={`${FIELD_CLASS} min-h-16 resize-y py-2 font-mono text-xs leading-relaxed`}
                  />
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={infer}
                  onClick={() => setInfer((v) => !v)}
                  className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl bg-[var(--bg)] px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-sunken)]"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-[var(--ink)]">
                      {t('dash.mem0.formInfer')}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-relaxed text-[var(--ink-muted)]">
                      {t('dash.mem0.formInferHint')}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                      infer ? 'justify-end bg-[var(--accent)]' : 'justify-start bg-[var(--ink-faint)]/40'
                    }`}
                  >
                    <motion.span
                      layout
                      transition={SPRING_BOUNCY}
                      className="h-4 w-4 rounded-full bg-[var(--bg)]"
                    />
                  </span>
                </button>
              </>
            )}

            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  role="alert"
                  className="rounded-lg bg-[var(--stop-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--stop)]"
                >
                  {error}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] px-5 py-3.5">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              transition={SPRING_TACTILE}
              onClick={onClose}
              disabled={submitting}
              className="min-h-11 rounded-lg bg-[var(--bg)] px-4 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)] disabled:opacity-50"
            >
              {t('dash.mem0.cancel')}
            </motion.button>
            <motion.button
              type="submit"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              transition={SPRING_TACTILE}
              disabled={submitting}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {submitting && (
                <span
                  aria-hidden="true"
                  className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
                />
              )}
              {submitting ? t('dash.mem0.saving') : t('dash.mem0.save')}
            </motion.button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
}

/* ────────────────────────── Delete Confirm Modal ────────────────────────── */

function DeleteConfirmModal({
  count,
  preview,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  count: number;
  preview: string;
  busy: boolean;
  error: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const title =
    count <= 1
      ? t('dash.mem0.deleteTitleOne')
      : fmtTemplate(t('dash.mem0.deleteTitleMany'), { count });

  return (
    <motion.div
      key="mem0-delete-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-4"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <motion.div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="mem0-delete-title"
        aria-describedby="mem0-delete-note"
        initial={{ opacity: 0, y: 22, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.97 }}
        transition={SPRING_TACTILE}
        onClick={(ev) => ev.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-[var(--surface)] p-5 shadow-[var(--shadow-floating)]"
      >
        <h3
          id="mem0-delete-title"
          className="font-[family-name:var(--font-display)] text-base font-bold text-[var(--ink)]"
        >
          {title}
        </h3>
        {preview && (
          <blockquote className="mt-3 rounded-lg bg-[var(--bg)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--ink-muted)]">
            <p className="line-clamp-3 break-words">{preview}</p>
            {count > 1 && (
              <p className="mt-1 text-[11px] font-semibold text-[var(--ink-faint)]">
                +{count - 1} {isEn ? 'more' : 'lainnya'}
              </p>
            )}
          </blockquote>
        )}
        <p id="mem0-delete-note" className="mt-3 text-xs leading-relaxed text-[var(--ink-muted)]">
          {t('dash.mem0.deleteNote')}
        </p>
        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              role="alert"
              className="mt-3 rounded-lg bg-[var(--stop-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--stop)]"
            >
              {error}
            </motion.div>
          )}
        </AnimatePresence>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={SPRING_TACTILE}
            onClick={onClose}
            disabled={busy}
            className="min-h-11 rounded-lg bg-[var(--bg)] px-4 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)] disabled:opacity-50"
          >
            {t('dash.mem0.cancel')}
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            transition={SPRING_TACTILE}
            onClick={onConfirm}
            disabled={busy}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--stop)] px-4 text-xs font-semibold text-[var(--bg)] transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {busy && (
              <span
                aria-hidden="true"
                className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
              />
            )}
            {busy ? t('dash.mem0.deleting') : t('dash.mem0.deleteConfirm')}
          </motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
}

/* ────────────────────────── Detail Drawer ────────────────────────── */

function MemoryDetailDrawer({
  item,
  copiedId,
  onClose,
  onEdit,
  onDelete,
  onCopyId,
}: {
  item: Mem0MemoryItem;
  copiedId: string | null;
  onClose: () => void;
  onEdit: (item: Mem0MemoryItem) => void;
  onDelete: (item: Mem0MemoryItem) => void;
  onCopyId: (id: string) => void;
}) {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const entries = metadataEntries(item.metadata);

  useEffect(() => {
    const timer = window.setTimeout(() => closeBtnRef.current?.focus(), 90);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <motion.div
      key="mem0-detail-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      className="fixed inset-0 z-50 flex items-center justify-end bg-black/65"
      onClick={onClose}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="mem0-detail-title"
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', stiffness: 290, damping: 32 }}
        onClick={(ev) => ev.stopPropagation()}
        className="flex h-full w-full max-w-xl flex-col bg-[var(--bg)]"
      >
        <div className="flex items-center justify-between gap-3 bg-[var(--surface)] px-5 py-4">
          <h3
            id="mem0-detail-title"
            className="font-[family-name:var(--font-display)] text-base font-bold text-[var(--ink)]"
          >
            {t('dash.mem0.detailTitle')}
          </h3>
          <motion.button
            ref={closeBtnRef}
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={onClose}
            className="min-h-10 rounded-lg bg-[var(--bg)] px-3.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)]"
          >
            {isEn ? 'Close' : 'Tutup'}
          </motion.button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5" data-lenis-prevent>
          <div className="rounded-xl bg-[var(--surface)] p-4">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--ink-faint)]">
              {isEn ? 'Memory' : 'Memori'}
            </div>
            <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--ink)]">
              {item.memory}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl bg-[var(--surface)] p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--ink-faint)]">
                {t('dash.mem0.createdAt')}
              </div>
              <div className="mt-1 text-xs font-semibold tabular-nums text-[var(--ink)]">
                {formatDateTime(item.created_at, isEn)}
              </div>
            </div>
            <div className="rounded-xl bg-[var(--surface)] p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--ink-faint)]">
                {t('dash.mem0.updatedAt')}
              </div>
              <div className="mt-1 text-xs font-semibold tabular-nums text-[var(--ink)]">
                {formatDateTime(item.updated_at, isEn)}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[var(--surface)] p-4">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--ink-faint)]">
              {t('dash.mem0.memoryId')}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              <code className="break-all text-xs text-[var(--ink)]">{item.id}</code>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => onCopyId(item.id)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-[var(--bg)] px-2.5 text-[11px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)]"
              >
                <AnimatePresence mode="wait" initial={false}>
                  {copiedId === item.id ? (
                    <motion.span
                      key="copied"
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      transition={SPRING_BOUNCY}
                      className="inline-flex items-center gap-1 text-[var(--ok)]"
                    >
                      <AnimatedCheckIcon className="h-3.5 w-3.5" />
                      {t('dash.mem0.copied')}
                    </motion.span>
                  ) : (
                    <span key="copy">{t('dash.mem0.copyId')}</span>
                  )}
                </AnimatePresence>
              </motion.button>
            </div>
          </div>

          {(item.user_id || item.agent_id || item.run_id) && (
            <div className="rounded-xl bg-[var(--surface)] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--ink-faint)]">
                Scope
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {item.user_id && <ScopeChip label="user" value={item.user_id} tone="accent" />}
                {item.agent_id && <ScopeChip label="agent" value={item.agent_id} tone="cobalt" />}
                {item.run_id && <ScopeChip label="run" value={item.run_id} tone="ok" />}
              </div>
            </div>
          )}

          {typeof item.score === 'number' && Number.isFinite(item.score) && (
            <div className="rounded-xl bg-[var(--surface)] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--ink-faint)]">
                {t('dash.mem0.score')}
              </div>
              <div className="mt-1 text-base font-bold tabular-nums text-[var(--accent)]">
                {(item.score * 100).toFixed(1)}%
                <span className="ml-2 text-xs font-medium text-[var(--ink-muted)]">
                  ({item.score.toFixed(3)})
                </span>
              </div>
            </div>
          )}

          {entries.length > 0 && (
            <div className="rounded-xl bg-[var(--surface)] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--ink-faint)]">
                {t('dash.mem0.metadata')}
              </div>
              <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-[var(--bg)] p-3 text-xs leading-relaxed text-[var(--ink)]">
                {JSON.stringify(item.metadata, null, 2)}
              </pre>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] bg-[var(--surface)] px-5 py-3.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={SPRING_TACTILE}
            onClick={() => onDelete(item)}
            className="min-h-11 rounded-lg bg-[var(--stop-soft)] px-4 text-xs font-semibold text-[var(--stop)] transition-colors hover:bg-[var(--stop)] hover:text-[var(--bg)]"
          >
            {t('dash.mem0.delete')}
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            transition={SPRING_TACTILE}
            onClick={() => onEdit(item)}
            className="min-h-11 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)]"
          >
            {t('dash.mem0.edit')}
          </motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
}

/* ────────────────────────── Entity Facet List ────────────────────────── */

function EntityList({
  title,
  items,
  scopeKey,
  onPick,
}: {
  title: string;
  items: Mem0FacetItem[];
  scopeKey: Exclude<ScopeType, 'all'>;
  onPick: (scope: Exclude<ScopeType, 'all'>, id: string) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-[var(--ink-faint)]">
        <span>{title}</span>
        <span className="tabular-nums">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="mt-1 text-xs text-[var(--ink-faint)]">—</p>
      ) : (
        <ul className="mt-1.5 space-y-1">
          {items.slice(0, 5).map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                onClick={() => onPick(scopeKey, entry.id)}
                className="flex min-h-9 w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left transition-colors hover:bg-[var(--bg)]"
              >
                <code className="truncate text-xs text-[var(--ink)]">{entry.id}</code>
                <span className="shrink-0 rounded bg-[var(--surface-sunken)] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[var(--ink-muted)]">
                  {entry.count}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ────────────────────────── Main Panel ────────────────────────── */

export function Mem0MemoriesPanel({ token, refreshSignal, onAuthLost }: Mem0MemoriesPanelProps) {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';

  const [overview, setOverview] = useState<Mem0OverviewPayload | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState('');
  const [via, setVia] = useState<Mem0Transport | null>(null);

  const [memories, setMemories] = useState<Mem0MemoryItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [mode, setMode] = useState<'list' | 'search'>('list');
  const [listLoading, setListLoading] = useState(true);
  const [listRefreshing, setListRefreshing] = useState(false);
  const [listError, setListError] = useState('');

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [scopeType, setScopeType] = useState<ScopeType>('all');
  const [scopeValue, setScopeValue] = useState('');
  const [debouncedScopeValue, setDebouncedScopeValue] = useState('');
  const [sortBy, setSortBy] = useState<SortMode>('newest');
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [reloadTick, setReloadTick] = useState(0);

  const [detailItem, setDetailItem] = useState<Mem0MemoryItem | null>(null);
  const [formModal, setFormModal] = useState<FormModalState | null>(null);
  const [deleteModal, setDeleteModal] = useState<{
    ids: string[];
    preview: string;
    busy: boolean;
    error: string;
  } | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const hasOverviewRef = useRef(false);
  const hasLoadedRef = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 320);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedScopeValue(scopeValue), 320);
    return () => window.clearTimeout(timer);
  }, [scopeValue]);

  useEffect(() => {
    if (debouncedQuery.trim()) {
      setSortBy('relevance');
    } else {
      setSortBy((prev) => (prev === 'relevance' ? 'newest' : prev));
    }
  }, [debouncedQuery]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    setPage(1);
    setSelectedIds(new Set());
  }, [debouncedQuery, scopeType, debouncedScopeValue, sortBy]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [page]);

  const fetchOverview = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) setOverviewLoading(true);
      setOverviewError('');
      try {
        const res = await fetch('/api/mem0?action=overview', {
          headers: { 'x-admin-token': token },
          cache: 'no-store',
        });
        if (res.status === 401 || res.status === 403) {
          onAuthLost();
          return;
        }
        const data = (await res.json().catch(() => null)) as
          | (Mem0OverviewPayload & { error?: string })
          | null;
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || `HTTP ${res.status}`);
        }
        hasOverviewRef.current = true;
        setOverview(data);
        if (data.via) setVia(data.via);
      } catch (err) {
        setOverviewError(
          err instanceof Error ? err.message : t('dash.mem0.loadError'),
        );
      } finally {
        setOverviewLoading(false);
      }
    },
    [onAuthLost, t, token],
  );

  const fetchMemories = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!token) return;
      const silent = Boolean(opts?.silent) || hasLoadedRef.current;
      if (silent) setListRefreshing(true);
      else setListLoading(true);
      setListError('');
      try {
        const qs = new URLSearchParams();
        qs.set('action', 'list');
        const q = debouncedQuery.trim();
        if (q) qs.set('q', q);
        if (scopeType !== 'all' && debouncedScopeValue.trim()) {
          qs.set(scopeType, debouncedScopeValue.trim());
        }
        qs.set('limit', '500');
        const res = await fetch(`/api/mem0?${qs.toString()}`, {
          headers: { 'x-admin-token': token },
          cache: 'no-store',
        });
        if (res.status === 401 || res.status === 403) {
          onAuthLost();
          return;
        }
        const data = (await res.json().catch(() => null)) as
          | (Mem0ListPayload & { error?: string })
          | null;
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || `HTTP ${res.status}`);
        }
        const list = Array.isArray(data.memories) ? data.memories : [];
        hasLoadedRef.current = true;
        setMemories(list);
        setTotalCount(Number(data.total ?? list.length));
        setMode(data.mode === 'search' ? 'search' : 'list');
        if (data.via) setVia(data.via);
        setSelectedIds((prev) => {
          if (prev.size === 0) return prev;
          const ids = new Set(list.map((m) => m.id));
          const next = new Set<string>();
          for (const id of prev) if (ids.has(id)) next.add(id);
          return next;
        });
      } catch (err) {
        setListError(err instanceof Error ? err.message : t('dash.mem0.loadError'));
      } finally {
        setListLoading(false);
        setListRefreshing(false);
      }
    },
    [debouncedQuery, debouncedScopeValue, onAuthLost, scopeType, t, token],
  );

  useEffect(() => {
    void fetchOverview(hasOverviewRef.current);
  }, [fetchOverview, refreshSignal, reloadTick]);

  useEffect(() => {
    void fetchMemories({ silent: hasLoadedRef.current });
  }, [fetchMemories, refreshSignal, reloadTick]);

  useEffect(() => {
    if (!detailItem) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !formModal && !deleteModal) setDetailItem(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteModal, detailItem, formModal]);

  const sortedMemories = useMemo(() => {
    const arr = [...memories];
    if (mode === 'search' && sortBy === 'relevance') {
      arr.sort(
        (a, b) =>
          (b.score ?? 0) - (a.score ?? 0) ||
          toTime(b.updated_at || b.created_at) - toTime(a.updated_at || a.created_at),
      );
    } else if (sortBy === 'oldest') {
      arr.sort(
        (a, b) =>
          toTime(a.updated_at || a.created_at) - toTime(b.updated_at || b.created_at),
      );
    } else {
      arr.sort(
        (a, b) =>
          toTime(b.updated_at || b.created_at) - toTime(a.updated_at || a.created_at),
      );
    }
    return arr;
  }, [memories, mode, sortBy]);

  const totalPages = Math.max(1, Math.ceil(sortedMemories.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const pageItems = useMemo(
    () => sortedMemories.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [safePage, sortedMemories],
  );

  const stats = overview?.stats;
  const server = overview?.server;
  const activeVia: Mem0Transport | null = overview?.via ?? via;
  const activeFilter = Boolean(
    debouncedQuery.trim() || (scopeType !== 'all' && debouncedScopeValue.trim()),
  );

  const usersCount = stats?.users.length ?? 0;
  const agentsCount = stats?.agents.length ?? 0;
  const runsCount = stats?.runs.length ?? 0;
  const embedderShort = server?.embedder ? server.embedder.split('/').pop() || server.embedder : 'MiniLM-L6-v2';

  const scopeSuggestions = useMemo(() => {
    if (!stats) return [] as string[];
    if (scopeType === 'user_id') return stats.users.map((u) => u.id);
    if (scopeType === 'agent_id') return stats.agents.map((a) => a.id);
    if (scopeType === 'run_id') return stats.runs.map((r) => r.id);
    return [] as string[];
  }, [scopeType, stats]);

  const formSuggestions: EntitySuggestions = useMemo(
    () => ({
      users: stats?.users.map((u) => u.id) || [],
      agents: stats?.agents.map((a) => a.id) || [],
      runs: stats?.runs.map((r) => r.id) || [],
    }),
    [stats],
  );

  const pageAllSelected =
    pageItems.length > 0 && pageItems.every((item) => selectedIds.has(item.id));

  const resetFilters = useCallback(() => {
    setQuery('');
    setDebouncedQuery('');
    setScopeType('all');
    setScopeValue('');
    setDebouncedScopeValue('');
    setSortBy('newest');
  }, []);

  const applyScopeFilter = useCallback(
    (nextScope: Exclude<ScopeType, 'all'>, id: string) => {
      setScopeType(nextScope);
      setScopeValue(id);
      setDebouncedScopeValue(id);
      setPage(1);
    },
    [],
  );

  const toggleSelectAllPage = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (pageItems.length > 0 && pageItems.every((item) => next.has(item.id))) {
        pageItems.forEach((item) => next.delete(item.id));
      } else {
        pageItems.forEach((item) => next.add(item.id));
      }
      return next;
    });
  }, [pageItems]);

  const toggleSelectOne = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleCopyId = useCallback(async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === id ? null : cur));
      }, 1600);
    } catch {
      // clipboard tidak tersedia
    }
  }, []);

  const handleFormSubmit = useCallback(
    async (payload: Mem0MutationPayload): Promise<SubmitResult> => {
      if (!token) return { ok: false, error: t('dash.mem0.saveError') };
      try {
        const res = await fetch('/api/mem0', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
          cache: 'no-store',
          body: JSON.stringify(payload),
        });
        if (res.status === 401 || res.status === 403) {
          onAuthLost();
          return { ok: false, error: isEn ? 'Admin session expired.' : 'Sesi admin berakhir.' };
        }
        const data = (await res.json().catch(() => null)) as
          | { ok?: boolean; error?: string }
          | null;
        if (!res.ok || !data?.ok) {
          return { ok: false, error: data?.error || `HTTP ${res.status}` };
        }
        setFormModal(null);
        setDetailItem(null);
        setNotice({
          kind: 'ok',
          text: payload.action === 'add' ? t('dash.mem0.savedAdd') : t('dash.mem0.savedEdit'),
        });
        setReloadTick((x) => x + 1);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : t('dash.mem0.saveError'),
        };
      }
    },
    [isEn, onAuthLost, t, token],
  );

  const openDelete = useCallback((ids: string[], preview: string) => {
    setDetailItem(null);
    setDeleteModal({ ids, preview, busy: false, error: '' });
  }, []);

  const openBulkDelete = useCallback(() => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    const first = sortedMemories.find((m) => selectedIds.has(m.id));
    setDeleteModal({ ids, preview: first?.memory || '', busy: false, error: '' });
  }, [selectedIds, sortedMemories]);

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteModal || deleteModal.busy) return;
    const ids = deleteModal.ids;
    setDeleteModal((cur) => (cur ? { ...cur, busy: true, error: '' } : cur));
    try {
      let deletedCount = 0;
      let errorMsg = '';

      if (ids.length === 1) {
        const res = await fetch('/api/mem0', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
          cache: 'no-store',
          body: JSON.stringify({ action: 'delete', id: ids[0] }),
        });
        if (res.status === 401 || res.status === 403) {
          onAuthLost();
          return;
        }
        const data = (await res.json().catch(() => null)) as
          | { ok?: boolean; error?: string }
          | null;
        if (res.ok && data?.ok) deletedCount = 1;
        else errorMsg = data?.error || `HTTP ${res.status}`;
      } else {
        const res = await fetch('/api/mem0', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
          cache: 'no-store',
          body: JSON.stringify({ action: 'delete_many', ids }),
        });
        if (res.status === 401 || res.status === 403) {
          onAuthLost();
          return;
        }
        const data = (await res.json().catch(() => null)) as
          | {
              ok?: boolean;
              error?: string;
              deletedCount?: number;
              failed?: Array<{ id: string; error: string }>;
            }
          | null;
        if (res.ok && data && typeof data.deletedCount === 'number') {
          deletedCount = data.deletedCount;
          if ((data.failed?.length || 0) > 0) {
            errorMsg = `${t('dash.mem0.deletePartial')} (${deletedCount}/${ids.length})`;
          } else if (!data.ok) {
            errorMsg = data.error || t('dash.mem0.deleteError');
          }
        } else {
          errorMsg = data?.error || `HTTP ${res.status}`;
        }
      }

      if (deletedCount > 0) {
        setReloadTick((x) => x + 1);
        setSelectedIds((prev) => {
          if (prev.size === 0) return prev;
          const next = new Set(prev);
          ids.forEach((id) => next.delete(id));
          return next;
        });
      }

      if (errorMsg || deletedCount === 0) {
        setDeleteModal((cur) =>
          cur ? { ...cur, busy: false, error: errorMsg || t('dash.mem0.deleteError') } : cur,
        );
        return;
      }

      setDeleteModal(null);
      setNotice({
        kind: 'ok',
        text:
          ids.length === 1
            ? t('dash.mem0.deletedOne')
            : fmtTemplate(t('dash.mem0.deletedMany'), { count: ids.length }),
      });
    } catch (err) {
      setDeleteModal((cur) =>
        cur
          ? {
              ...cur,
              busy: false,
              error: err instanceof Error ? err.message : t('dash.mem0.deleteError'),
            }
          : cur,
      );
    }
  }, [deleteModal, onAuthLost, t, token]);

  const refreshBusy =
    (overviewLoading && !overview) || listLoading || listRefreshing;

  const kpiCards: Array<{
    id: string;
    label: string;
    value: string;
    sub: string;
    valueClass?: string;
  }> = [
    {
      id: 'total',
      label: t('dash.mem0.statTotal'),
      value: overview || hasLoadedRef.current ? String(stats?.total ?? totalCount) : '--',
      sub: `${usersCount} user · ${agentsCount} agent · ${runsCount} run`,
      valueClass: 'text-[var(--ink)]',
    },
    {
      id: 'models',
      label: t('dash.mem0.statModels'),
      value: server ? `${server.keys} ${isEn ? 'keys' : 'kunci'}` : '--',
      sub: server?.models?.length
        ? `${server.models[0]}${server.models.length > 1 ? ` +${server.models.length - 1}` : ''}`
        : t('dash.mem0.statModelsSub'),
      valueClass: 'text-[var(--ink)]',
    },
    {
      id: 'vector',
      label: t('dash.mem0.statVector'),
      value: server?.embeddingDims ? `${server.embeddingDims}d` : '--',
      sub: `${t('dash.mem0.statVectorSub')} · ${embedderShort}`,
      valueClass: 'text-[var(--ink)]',
    },
    {
      id: 'connection',
      label: t('dash.mem0.statConnection'),
      value: server ? t('dash.mem0.serverOnline') : overviewError ? t('dash.mem0.serverOffline') : '--',
      sub: server
        ? `${activeVia === 'bridge' ? t('dash.mem0.transportBridge') : t('dash.mem0.transportDirect')}${server.version ? ` · v${server.version}` : ''}`
        : t('dash.mem0.statConnectionSub'),
      valueClass: server ? 'text-[var(--ok)]' : overviewError ? 'text-[var(--stop)]' : 'text-[var(--ink)]',
    },
  ];

  const serverRows: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: t('dash.mem0.serverBackend'), value: server?.backend || 'oss-vps', mono: true },
    {
      label: t('dash.mem0.serverTransport'),
      value:
        activeVia === 'bridge'
          ? t('dash.mem0.transportBridge')
          : t('dash.mem0.transportDirect'),
    },
    { label: t('dash.mem0.serverKeys'), value: server ? String(server.keys) : '--' },
    {
      label: t('dash.mem0.serverEmbedder'),
      value: embedderShort,
      mono: true,
    },
    {
      label: t('dash.mem0.serverCollection'),
      value: server?.collection || 'mem0_memories',
      mono: true,
    },
  ];

  const entityGroups: Array<{ titleKey: string; items: Mem0FacetItem[]; scopeKey: Exclude<ScopeType, 'all'> }> = [
    { titleKey: 'dash.mem0.entityUsers', items: stats?.users || [], scopeKey: 'user_id' },
    { titleKey: 'dash.mem0.entityAgents', items: stats?.agents || [], scopeKey: 'agent_id' },
    { titleKey: 'dash.mem0.entityRuns', items: stats?.runs || [], scopeKey: 'run_id' },
  ];

  return (
    <div className="space-y-6">
      <AnimatePresence>
        {overviewError && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={SPRING_TACTILE}
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--stop-soft)] px-4 py-3 text-xs font-semibold text-[var(--stop)]"
          >
            <span>{overviewError}</span>
            <button
              type="button"
              onClick={() => setReloadTick((x) => x + 1)}
              className="rounded-md bg-[var(--bg)] px-3 py-1.5 font-semibold text-[var(--stop)]"
            >
              {t('dash.mem0.retry')}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {notice && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={SPRING_TACTILE}
            role="status"
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs font-semibold ${
              notice.kind === 'ok'
                ? 'bg-[var(--ok-soft)] text-[var(--ok)]'
                : 'bg-[var(--stop-soft)] text-[var(--stop)]'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="rounded-md bg-[var(--bg)] px-2.5 py-1 text-[11px] font-semibold text-current"
            >
              {isEn ? 'Dismiss' : 'Tutup'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <ScrollReveal direction="up">
        <section className="rounded-2xl bg-[var(--surface)] p-4 sm:p-5">
          <div className="flex flex-col gap-3 pb-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-[var(--ink)]">
                  {t('dash.mem0.panelTitle')}
                </h2>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                    server
                      ? 'bg-[var(--ok-soft)] text-[var(--ok)]'
                      : overviewError
                        ? 'bg-[var(--stop-soft)] text-[var(--stop)]'
                        : 'bg-[var(--surface-sunken)] text-[var(--ink-muted)]'
                  }`}
                >
                  {server ? 'MEM0 OSS ACTIVE' : overviewError ? 'MEM0 OSS OFFLINE' : 'MEM0 OSS'}
                </span>
                {activeVia && (
                  <span className="rounded-md bg-[var(--surface-sunken)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-muted)]">
                    {activeVia === 'bridge'
                      ? t('dash.mem0.transportBridge')
                      : t('dash.mem0.transportDirect')}
                  </span>
                )}
              </div>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[var(--ink-muted)]">
                {t('dash.mem0.panelSubtitle')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.95 }}
                transition={SPRING_TACTILE}
                onClick={() => setReloadTick((x) => x + 1)}
                disabled={refreshBusy}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--bg)] px-3.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)] disabled:opacity-50"
              >
                <RefreshSpinIcon className={`h-4 w-4 ${refreshBusy ? 'animate-spin' : ''}`} />
                <span>{t('dash.mem0.refresh')}</span>
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.95 }}
                transition={SPRING_TACTILE}
                onClick={() => setFormModal({ mode: 'add' })}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)]"
              >
                <span aria-hidden="true" className="text-sm font-bold leading-none">+</span>
                <span>{t('dash.mem0.addMemory')}</span>
              </motion.button>
            </div>
          </div>

          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {kpiCards.map((card) => (
              <motion.div
                key={card.id}
                whileHover={{ y: -3 }}
                transition={SPRING_TACTILE}
                className="rounded-xl bg-[var(--bg)] p-3.5"
              >
                <div className="text-xs font-semibold text-[var(--ink-muted)]">{card.label}</div>
                <div
                  className={`mt-1 truncate font-[family-name:var(--font-display)] text-2xl font-bold tabular-nums ${card.valueClass || 'text-[var(--ink)]'}`}
                  title={card.value}
                >
                  {card.value}
                </div>
                <div className="mt-1 truncate text-xs text-[var(--ink-muted)]" title={card.sub}>
                  {card.sub}
                </div>
              </motion.div>
            ))}
          </section>
        </section>
      </ScrollReveal>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: memory browser */}
        <div className="lg:col-span-8">
          <ScrollReveal direction="up">
            <section className="rounded-2xl bg-[var(--surface)] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-[family-name:var(--font-display)] text-base font-bold tracking-tight text-[var(--ink)]">
                    {t('dash.mem0.listTitle')}
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                    {mode === 'search'
                      ? `${fmtTemplate(t('dash.mem0.searchSummary'), { q: debouncedQuery.trim() })} · ${sortedMemories.length} ${t('dash.mem0.countSuffix')}`
                      : `${sortedMemories.length} ${t('dash.mem0.countSuffix')}${
                          !activeFilter && totalCount > sortedMemories.length
                            ? ` / ${totalCount}`
                            : ''
                        }`}
                  </p>
                </div>
                {listRefreshing && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--ink-muted)]">
                    <RefreshSpinIcon className="h-3.5 w-3.5 animate-spin" />
                    {isEn ? 'Syncing...' : 'Menyinkronkan...'}
                  </span>
                )}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
                <div className="md:col-span-5">
                  <label htmlFor="mem0-search" className={LABEL_CLASS}>
                    {t('dash.mem0.searchMode')}
                  </label>
                  <input
                    id="mem0-search"
                    type="search"
                    value={query}
                    onChange={(ev) => setQuery(ev.target.value)}
                    placeholder={t('dash.mem0.searchPh')}
                    className={FIELD_CLASS}
                  />
                </div>
                <div className="md:col-span-3">
                  <label htmlFor="mem0-scope-type" className={LABEL_CLASS}>
                    {t('dash.mem0.filterScope')}
                  </label>
                  <select
                    id="mem0-scope-type"
                    value={scopeType}
                    onChange={(ev) => {
                      const next = ev.target.value as ScopeType;
                      setScopeType(next);
                      if (next === 'all') setScopeValue('');
                    }}
                    className={FIELD_CLASS}
                  >
                    <option value="all">{t('dash.mem0.scopeAll')}</option>
                    <option value="user_id">{t('dash.mem0.scopeUser')}</option>
                    <option value="agent_id">{t('dash.mem0.scopeAgent')}</option>
                    <option value="run_id">{t('dash.mem0.scopeRun')}</option>
                  </select>
                </div>
                <div className="md:col-span-4">
                  <label htmlFor="mem0-scope-value" className={LABEL_CLASS}>
                    {scopeType === 'all' ? t('dash.mem0.scopeAll') : t('dash.mem0.filterScope')}
                  </label>
                  <input
                    id="mem0-scope-value"
                    type="text"
                    list="mem0-scope-suggestions"
                    value={scopeValue}
                    onChange={(ev) => setScopeValue(ev.target.value)}
                    disabled={scopeType === 'all'}
                    autoComplete="off"
                    placeholder={
                      scopeType === 'all' ? t('dash.mem0.scopeAll') : t('dash.mem0.scopeValuePh')
                    }
                    className={FIELD_CLASS}
                  />
                  <datalist id="mem0-scope-suggestions">
                    {scopeSuggestions.map((value) => (
                      <option key={value} value={value} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <label
                    htmlFor="mem0-sort"
                    className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-[var(--ink-faint)]"
                  >
                    {t('dash.mem0.sortLabel')}
                  </label>
                  <select
                    id="mem0-sort"
                    value={sortBy}
                    onChange={(ev) => setSortBy(ev.target.value as SortMode)}
                    className="min-h-10 rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                  >
                    {debouncedQuery.trim() !== '' && (
                      <option value="relevance">{t('dash.mem0.sortRelevance')}</option>
                    )}
                    <option value="newest">{t('dash.mem0.sortNewest')}</option>
                    <option value="oldest">{t('dash.mem0.sortOldest')}</option>
                  </select>
                </div>

                {activeFilter && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {debouncedQuery.trim() && (
                      <span className="rounded-md bg-[var(--cobalt-soft)] px-2.5 py-1 font-semibold text-[var(--cobalt)]">
                        {fmtTemplate(t('dash.mem0.searchSummary'), {
                          q: debouncedQuery.trim(),
                        })}
                      </span>
                    )}
                    {scopeType !== 'all' && debouncedScopeValue.trim() && (
                      <span className="rounded-md bg-[var(--accent-soft)] px-2.5 py-1 font-semibold text-[var(--accent)]">
                        {scopeType}: {debouncedScopeValue.trim()}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="min-h-9 rounded-md bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)]"
                    >
                      {t('dash.mem0.resetFilter')}
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--surface-sunken)] px-3.5 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 rounded-full ${
                        mode === 'search' ? 'bg-[var(--cobalt)]' : 'bg-[var(--ok)]'
                      }`}
                    />
                    {mode === 'search' ? t('dash.mem0.searchMode') : t('dash.mem0.listMode')}
                  </span>
                  <span className="tabular-nums text-[var(--ink-muted)]">
                    {sortedMemories.length} {t('dash.mem0.countSuffix')}
                  </span>
                </div>
                {selectedIds.size > 0 && (
                  <span className="font-semibold tabular-nums text-[var(--accent)]">
                    {fmtTemplate(t('dash.mem0.selectedCount'), { count: selectedIds.size })}
                  </span>
                )}
              </div>

              <AnimatePresence>
                {listError && (
                  <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    role="alert"
                    className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[var(--stop-soft)] px-4 py-3 text-xs font-semibold text-[var(--stop)]"
                  >
                    <span>{listError || t('dash.mem0.loadError')}</span>
                    <button
                      type="button"
                      onClick={() => void fetchMemories({ silent: true })}
                      className="rounded bg-[var(--bg)] px-2.5 py-1 font-semibold text-[var(--stop)]"
                    >
                      {t('dash.mem0.retry')}
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              {listLoading && memories.length === 0 ? (
                <div className="mt-4 space-y-2.5" aria-busy="true" aria-label={t('dash.mem0.loading')}>
                  {[1, 2, 3, 4].map((item) => (
                    <div
                      key={item}
                      className="h-24 rounded-xl bg-[var(--bg)]/60 opacity-70"
                    />
                  ))}
                </div>
              ) : sortedMemories.length === 0 ? (
                <div className="mt-4 rounded-xl bg-[var(--bg)] px-4 py-10 text-center">
                  <p className="text-sm font-semibold text-[var(--ink)]">
                    {activeFilter ? t('dash.mem0.emptyFiltered') : t('dash.mem0.empty')}
                  </p>
                  {!activeFilter && (
                    <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[var(--ink-muted)]">
                      {t('dash.mem0.emptyHint')}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    {activeFilter ? (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="min-h-10 rounded-lg bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)]"
                      >
                        {t('dash.mem0.resetFilter')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setFormModal({ mode: 'add' })}
                        className="min-h-10 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)]"
                      >
                        + {t('dash.mem0.addMemory')}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--surface-sunken)] px-3 py-2">
                    <label className="flex min-h-9 cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--ink)]">
                      <input
                        type="checkbox"
                        checked={pageAllSelected}
                        onChange={toggleSelectAllPage}
                        className="h-4 w-4 accent-[var(--accent)]"
                      />
                      <span>{t('dash.mem0.selectAll')}</span>
                    </label>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      transition={SPRING_TACTILE}
                      onClick={openBulkDelete}
                      disabled={selectedIds.size === 0}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-[var(--stop-soft)] px-3 text-xs font-semibold text-[var(--stop)] transition-colors hover:bg-[var(--stop)] hover:text-[var(--bg)] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <span>
                        {t('dash.mem0.deleteSelected')}
                        {selectedIds.size > 0 ? ` (${selectedIds.size})` : ''}
                      </span>
                    </motion.button>
                  </div>

                  <ul className="mt-2.5 space-y-2.5">
                    {pageItems.map((item) => {
                      const entries = metadataEntries(item.metadata);
                      const checked = selectedIds.has(item.id);
                      const when = item.updated_at || item.created_at;
                      return (
                        <li
                          key={item.id}
                          className={`rounded-xl bg-[var(--bg)] p-3.5 transition-colors ${
                            checked ? 'ring-1 ring-[var(--accent)]' : ''
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSelectOne(item.id)}
                              aria-label={isEn ? `Select memory ${item.id}` : `Pilih memori ${item.id}`}
                              className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <p className="min-w-0 break-words text-sm leading-relaxed text-[var(--ink)]">
                                  {item.memory}
                                </p>
                                {mode === 'search' &&
                                  typeof item.score === 'number' &&
                                  Number.isFinite(item.score) && (
                                    <span className="shrink-0 rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[var(--accent)]">
                                      {(item.score * 100).toFixed(0)}%
                                    </span>
                                  )}
                              </div>

                              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                                {item.user_id && (
                                  <ScopeChip label="user" value={item.user_id} tone="accent" />
                                )}
                                {item.agent_id && (
                                  <ScopeChip label="agent" value={item.agent_id} tone="cobalt" />
                                )}
                                {item.run_id && (
                                  <ScopeChip label="run" value={item.run_id} tone="ok" />
                                )}
                                {entries.length > 0 && (
                                  <span className="rounded-md bg-[var(--surface)] px-2 py-0.5 font-semibold text-[var(--ink-muted)]">
                                    {fmtTemplate(t('dash.mem0.metadataCount'), {
                                      count: entries.length,
                                    })}
                                  </span>
                                )}
                                <span className="tabular-nums text-[var(--ink-faint)]">
                                  {formatDateTime(when, isEn)}
                                </span>
                              </div>

                              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setDetailItem(item)}
                                  className="min-h-9 rounded-md bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)]"
                                >
                                  {t('dash.mem0.detail')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDetailItem(null);
                                    setFormModal({ mode: 'edit', item });
                                  }}
                                  className="min-h-9 rounded-md bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)]"
                                >
                                  {t('dash.mem0.edit')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openDelete([item.id], item.memory)}
                                  className="min-h-9 rounded-md bg-[var(--stop-soft)] px-2.5 text-[11px] font-semibold text-[var(--stop)] transition-colors hover:bg-[var(--stop)] hover:text-[var(--bg)]"
                                >
                                  {t('dash.mem0.delete')}
                                </button>
                                <code
                                  title={item.id}
                                  className="ml-auto hidden max-w-[180px] truncate text-[10px] text-[var(--ink-faint)] sm:block"
                                >
                                  {item.id}
                                </code>
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3.5 text-xs">
                    <span className="tabular-nums font-medium text-[var(--ink-muted)]">
                      {fmtTemplate(t('dash.mem0.pageOf'), {
                        page: safePage,
                        total: totalPages,
                      })}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="min-h-10 rounded-lg bg-[var(--bg)] px-3.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {t('dash.mem0.prevPage')}
                      </button>
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        className="min-h-10 rounded-lg bg-[var(--bg)] px-3.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-sunken)] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {t('dash.mem0.nextPage')}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </section>
          </ScrollReveal>
        </div>

        {/* Right: server, entities, activity */}
        <aside className="space-y-4 lg:col-span-4">
          <ScrollReveal direction="up">
            <section className="rounded-2xl bg-[var(--surface)] p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-[family-name:var(--font-display)] text-sm font-bold tracking-tight text-[var(--ink)]">
                  {t('dash.mem0.serverStatus')}
                </h3>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                    server
                      ? 'bg-[var(--ok-soft)] text-[var(--ok)]'
                      : overviewError
                        ? 'bg-[var(--stop-soft)] text-[var(--stop)]'
                        : 'bg-[var(--surface-sunken)] text-[var(--ink-muted)]'
                  }`}
                >
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
                  {server
                    ? t('dash.mem0.serverOnline')
                    : overviewError
                      ? t('dash.mem0.serverOffline')
                      : '...'}
                </span>
              </div>
              <dl className="mt-3 space-y-2">
                {serverRows.map((row) => (
                  <div
                    key={row.label}
                    className="flex items-start justify-between gap-3 rounded-lg bg-[var(--bg)] px-3 py-2"
                  >
                    <dt className="shrink-0 text-[11px] font-semibold text-[var(--ink-muted)]">
                      {row.label}
                    </dt>
                    <dd
                      className={`min-w-0 break-words text-right text-xs font-semibold text-[var(--ink)] ${
                        row.mono ? 'font-mono text-[11px]' : ''
                      }`}
                    >
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
              {server?.models && server.models.length > 0 && (
                <div className="mt-3">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--ink-faint)]">
                    {t('dash.mem0.serverModels')}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {server.models.map((model) => (
                      <code
                        key={model}
                        className="rounded-md bg-[var(--bg)] px-2 py-1 text-[10px] font-semibold text-[var(--ink-muted)]"
                      >
                        {model}
                      </code>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </ScrollReveal>

          <ScrollReveal direction="up">
            <section className="rounded-2xl bg-[var(--surface)] p-4">
              <h3 className="font-[family-name:var(--font-display)] text-sm font-bold tracking-tight text-[var(--ink)]">
                {t('dash.mem0.entitiesTitle')}
              </h3>
              {stats && (usersCount > 0 || agentsCount > 0 || runsCount > 0) ? (
                <div className="mt-3 space-y-3.5">
                  {entityGroups.map((group) => (
                    <EntityList
                      key={group.scopeKey}
                      title={t(group.titleKey)}
                      items={group.items}
                      scopeKey={group.scopeKey}
                      onPick={applyScopeFilter}
                    />
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-[var(--ink-muted)]">{t('dash.mem0.noEntities')}</p>
              )}
            </section>
          </ScrollReveal>

          <ScrollReveal direction="up">
            <section className="rounded-2xl bg-[var(--surface)] p-4">
              <h3 className="font-[family-name:var(--font-display)] text-sm font-bold tracking-tight text-[var(--ink)]">
                {t('dash.mem0.activityTitle')}
              </h3>
              {overview && overview.history.length > 0 ? (
                <ul className="mt-3 space-y-2">
                  {overview.history.slice(0, 8).map((entry: Mem0HistoryItem) => {
                    const preview =
                      entry.event.toUpperCase() === 'DELETE'
                        ? entry.old_memory
                        : entry.new_memory || entry.old_memory;
                    return (
                      <li key={entry.id} className="rounded-lg bg-[var(--bg)] px-3 py-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${eventBadgeClass(entry.event)}`}
                          >
                            {entry.event}
                          </span>
                          <span className="text-[10px] tabular-nums text-[var(--ink-faint)]">
                            {formatDateTime(entry.updated_at || entry.created_at, isEn)}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 break-words text-xs leading-relaxed text-[var(--ink-muted)]">
                          {preview || '-'}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-[var(--ink-muted)]">{t('dash.mem0.noActivity')}</p>
              )}
            </section>
          </ScrollReveal>
        </aside>
      </div>

      {/* Detail drawer */}
      <AnimatePresence>
        {detailItem && (
          <MemoryDetailDrawer
            key={`mem0-detail-${detailItem.id}`}
            item={detailItem}
            copiedId={copiedId}
            onClose={() => setDetailItem(null)}
            onCopyId={(id) => void handleCopyId(id)}
            onEdit={(item) => {
              setDetailItem(null);
              setFormModal({ mode: 'edit', item });
            }}
            onDelete={(item) => openDelete([item.id], item.memory)}
          />
        )}
      </AnimatePresence>

      {/* Add / edit modal */}
      <AnimatePresence>
        {formModal && (
          <MemoryFormModal
            key="mem0-form-modal"
            modal={formModal}
            suggestions={formSuggestions}
            onClose={() => setFormModal(null)}
            onSubmit={handleFormSubmit}
          />
        )}
      </AnimatePresence>

      {/* Delete confirm modal */}
      <AnimatePresence>
        {deleteModal && (
          <DeleteConfirmModal
            key="mem0-delete-modal"
            count={deleteModal.ids.length}
            preview={deleteModal.preview}
            busy={deleteModal.busy}
            error={deleteModal.error}
            onClose={() => {
              if (!deleteModal.busy) setDeleteModal(null);
            }}
            onConfirm={() => void handleConfirmDelete()}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
