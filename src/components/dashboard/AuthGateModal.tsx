'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ShieldGateIcon } from '@/components/icons/SwitchboardIcons';
import { useI18n } from '@/lib/i18n';

interface AuthGateModalProps {
  externalNotice?: string;
  onAuthenticated: (token: string, expiresAtMs: number) => void;
}

export function AuthGateModal({ externalNotice, onAuthenticated }: AuthGateModalProps) {
  const { lang, t } = useI18n();
  const [view, setView] = useState<'pin' | 'reset'>('pin');
  const [resetStep, setResetStep] = useState<1 | 2>(1);

  const [pin, setPin] = useState('');
  const [attemptsLeft, setAttemptsLeft] = useState<number | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [maskedEmail, setMaskedEmail] = useState('admin***@gmail.com');

  const [pinAlert, setPinAlert] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  const [resetAlert, setResetAlert] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  const [submittingPin, setSubmittingPin] = useState(false);
  const [shaking, setShaking] = useState(false);

  const [otpCode, setOtpCode] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [savingPin, setSavingPin] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);

  const pinRef = useRef<HTMLInputElement>(null);
  const otpRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (externalNotice) {
      setPinAlert({ kind: 'error', text: externalNotice });
    }
  }, [externalNotice]);

  useEffect(() => {
    let active = true;
    fetch('/api/admin-otp?action=get_auth_state', { cache: 'no-store' })
      .then((res) => res.json().catch(() => null))
      .then((data) => {
        if (!active || !data?.success) return;
        if (data.target_email_masked) setMaskedEmail(data.target_email_masked);
        if (typeof data.remaining_attempts === 'number') {
          setAttemptsLeft(data.remaining_attempts);
        }
        if (data.is_locked) {
          setIsLocked(true);
          setPinAlert({
            kind: 'error',
            text:
              lang === 'en'
                ? 'Locked for 1 minute due to failed attempts. Use Email OTP Reset if needed.'
                : 'Akses terkunci 1 menit karena batas percobaan terlampaui. Tunggu atau pakai Reset Email.',
          });
        }
      })
      .catch(() => {});
    pinRef.current?.focus();
    return () => {
      active = false;
    };
  }, [lang]);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = setInterval(() => {
      setResendSeconds((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendSeconds]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && view === 'reset') {
        setView('pin');
        setResetAlert(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view]);

  const triggerShake = () => {
    setShaking(false);
    requestAnimationFrame(() => {
      setShaking(true);
      setTimeout(() => setShaking(false), 380);
    });
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pin.trim();
    if (!cleaned) {
      pinRef.current?.focus();
      return;
    }

    setSubmittingPin(true);
    setPinAlert(null);

    try {
      const res = await fetch('/api/admin-otp?action=verify_pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify_pin', pin: cleaned }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.verified && data?.session_token) {
        const duration = Number(data.duration_ms) || 15 * 60 * 1000;
        onAuthenticated(data.session_token, Date.now() + duration);
        return;
      }

      triggerShake();
      setPin('');
      pinRef.current?.focus();
      setPinAlert({
        kind: 'error',
        text: data?.message || (lang === 'en' ? 'Incorrect Master PIN.' : 'Master PIN salah.'),
      });
      if (typeof data?.remaining_attempts === 'number') {
        setAttemptsLeft(data.remaining_attempts);
      }
      if (data?.is_locked) {
        setIsLocked(true);
        setAttemptsLeft(0);
      }
    } catch {
      triggerShake();
      setPinAlert({
        kind: 'error',
        text:
          lang === 'en'
            ? 'Failed to reach authentication server.'
            : 'Gagal menghubungi server keamanan. Silakan coba lagi.',
      });
    } finally {
      setSubmittingPin(false);
    }
  };

  const handleSendOtp = async () => {
    setSendingOtp(true);
    setResetAlert({
      kind: 'ok',
      text: lang === 'en' ? 'Sending OTP to admin email...' : 'Mengirim kode OTP ke email admin...',
    });

    try {
      const res = await fetch('/api/admin-otp?action=send_otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_otp' }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        if (data.target_email_masked) setMaskedEmail(data.target_email_masked);
        setResetAlert({ kind: 'ok', text: data.message });
        setResetStep(2);
        setResendSeconds(60);
        setTimeout(() => otpRef.current?.focus(), 60);
      } else {
        setResetAlert({
          kind: 'error',
          text: data?.message || (lang === 'en' ? 'Failed to send OTP.' : 'Gagal mengirim OTP.'),
        });
      }
    } catch {
      setResetAlert({
        kind: 'error',
        text: lang === 'en' ? 'Network error sending OTP.' : 'Kesalahan jaringan saat mengirim OTP.',
      });
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSaveNewPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setResetAlert({
        kind: 'error',
        text: lang === 'en' ? 'OTP code must be 6 digits.' : 'Kode OTP harus 6 digit angka.',
      });
      triggerShake();
      return;
    }
    if (newPin.trim().length < 4 || newPin.trim().length > 8 || !/^\d+$/.test(newPin.trim())) {
      setResetAlert({
        kind: 'error',
        text: lang === 'en' ? 'PIN must be 4 to 8 digits.' : 'Master PIN baru harus 4 sampai 8 digit.',
      });
      triggerShake();
      return;
    }
    if (newPin.trim() !== confirmPin.trim()) {
      setResetAlert({
        kind: 'error',
        text: lang === 'en' ? 'PIN confirmation mismatch.' : 'Konfirmasi PIN baru tidak cocok.',
      });
      triggerShake();
      return;
    }

    setSavingPin(true);
    setResetAlert({
      kind: 'ok',
      text: lang === 'en' ? 'Verifying OTP...' : 'Memverifikasi OTP dan menyimpan PIN...',
    });

    try {
      const res = await fetch('/api/admin-otp?action=verify_otp_and_reset_pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_otp_and_reset_pin',
          otp_code: otpCode.trim(),
          new_pin: newPin.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setView('pin');
        setResetStep(1);
        setOtpCode('');
        setNewPin('');
        setConfirmPin('');
        setIsLocked(false);
        setPinAlert({
          kind: 'ok',
          text:
            data.message ||
            (lang === 'en'
              ? 'New PIN saved. Sign in now.'
              : 'PIN baru disimpan. Silakan login kembali.'),
        });
        setTimeout(() => pinRef.current?.focus(), 60);
      } else {
        triggerShake();
        setResetAlert({
          kind: 'error',
          text: data?.message || (lang === 'en' ? 'Reset failed.' : 'Gagal mereset Master PIN.'),
        });
      }
    } catch {
      triggerShake();
      setResetAlert({
        kind: 'error',
        text: lang === 'en' ? 'Connection error.' : 'Kesalahan koneksi saat mereset PIN.',
      });
    } finally {
      setSavingPin(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg)]/95 px-4 py-8"
    >
      <div
        className={`t-shake w-full max-w-[430px] rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] p-6 sm:p-7 ${
          shaking ? 'is-shaking' : ''
        }`}
      >
        <div className="flex items-center justify-between">
          {view === 'pin' ? (
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              <span>&larr;</span>
              <span>{t('dash.backHome')}</span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => {
                setView('pin');
                setResetAlert(null);
              }}
              className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              <span>&larr;</span>
              <span>{t('dash.auth.backPin')}</span>
            </button>
          )}

          <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] text-[var(--accent)]">
            <ShieldGateIcon className="h-5 w-5" />
          </span>
        </div>

        {view === 'pin' ? (
          <div className="mt-4">
            <h1
              id="auth-dialog-title"
              className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-[var(--ink)]"
            >
              {t('dash.auth.title')}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--ink-muted)]">{t('dash.auth.sub')}</p>

            {pinAlert && (
              <div
                role="status"
                aria-live="polite"
                className={`mt-4 rounded-lg border px-3.5 py-2.5 text-xs font-semibold ${
                  pinAlert.kind === 'error'
                    ? 'border-[var(--stop)] bg-[var(--stop-soft)] text-[var(--stop)]'
                    : 'border-[var(--ok)] bg-[var(--ok-soft)] text-[var(--ok)]'
                }`}
              >
                {pinAlert.text}
              </div>
            )}

            <form onSubmit={handlePinSubmit} className="mt-5 space-y-3.5">
              <div>
                <label htmlFor="pin-input" className="sr-only">
                  Master PIN
                </label>
                <input
                  ref={pinRef}
                  id="pin-input"
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  autoComplete="current-password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder={t('dash.auth.pinPh')}
                  className="min-h-12 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-4 text-center text-lg font-bold tracking-[0.25em] text-[var(--ink)] tabular-nums placeholder:tracking-normal placeholder:text-sm placeholder:font-normal placeholder:text-[var(--ink-faint)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submittingPin}
                className="min-h-12 w-full rounded-lg bg-[var(--accent)] px-4 py-3 text-sm font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60 active:scale-[0.98]"
              >
                {submittingPin ? t('dash.auth.verifying') : t('dash.auth.submit')}
              </button>
            </form>

            <div className="mt-4 flex items-center justify-between text-xs text-[var(--ink-muted)]">
              <span
                className={`font-semibold ${
                  isLocked || attemptsLeft === 0
                    ? 'text-[var(--stop)]'
                    : typeof attemptsLeft === 'number' && attemptsLeft <= 2
                      ? 'text-[var(--warn)]'
                      : 'text-[var(--ink-muted)]'
                }`}
              >
                {isLocked
                  ? lang === 'en'
                    ? 'Locked 1m'
                    : 'Terkunci 1m'
                  : typeof attemptsLeft === 'number'
                    ? `${t('dash.auth.attempts')}: ${attemptsLeft}x`
                    : `${t('dash.auth.attempts')}: 5x`}
              </span>

              <button
                type="button"
                onClick={() => {
                  setView('reset');
                  setResetStep(1);
                  setResetAlert(null);
                }}
                className="min-h-11 font-semibold text-[var(--accent)] hover:underline underline-offset-4"
              >
                {t('dash.auth.forgot')}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4">
            <h1
              id="auth-dialog-title"
              className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-[var(--ink)]"
            >
              {t('dash.auth.resetTitle')}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
              {t('dash.auth.resetSent')}{' '}
              <code className="font-bold text-[var(--ink)]">
                {maskedEmail}
              </code>
            </p>

            {resetAlert && (
              <div
                role="status"
                aria-live="polite"
                className={`mt-4 rounded-lg border px-3.5 py-2.5 text-xs font-semibold ${
                  resetAlert.kind === 'error'
                    ? 'border-[var(--stop)] bg-[var(--stop-soft)] text-[var(--stop)]'
                    : 'border-[var(--ok)] bg-[var(--ok-soft)] text-[var(--ok)]'
                }`}
              >
                {resetAlert.text}
              </div>
            )}

            {resetStep === 1 ? (
              <div className="mt-5 space-y-3">
                <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                  {t('dash.auth.resetStep1')}
                </p>
                <button
                  type="button"
                  disabled={sendingOtp}
                  onClick={handleSendOtp}
                  className="min-h-12 w-full rounded-lg bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
                >
                  {t('dash.auth.sendCode')}
                </button>
                <button
                  type="button"
                  onClick={() => setView('pin')}
                  className="min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-4 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-sunken)]"
                >
                  {t('dash.auth.cancelReset')}
                </button>
              </div>
            ) : (
              <form onSubmit={handleSaveNewPin} className="mt-5 space-y-3">
                <div>
                  <label htmlFor="otp-input" className="block text-xs font-semibold text-[var(--ink)]">
                    {t('dash.auth.otpLabel')}
                  </label>
                  <input
                    ref={otpRef}
                    id="otp-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    autoComplete="one-time-code"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="123456"
                    className="mt-1 min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm font-semibold tabular-nums text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="new-pin-input" className="block text-xs font-semibold text-[var(--ink)]">
                    {t('dash.auth.newPinLabel')}
                  </label>
                  <input
                    id="new-pin-input"
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    autoComplete="new-password"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    className="mt-1 min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="confirm-pin-input" className="block text-xs font-semibold text-[var(--ink)]">
                    {t('dash.auth.confirmPinLabel')}
                  </label>
                  <input
                    id="confirm-pin-input"
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    autoComplete="new-password"
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value)}
                    className="mt-1 min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingPin}
                  className="min-h-12 w-full rounded-lg bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
                >
                  {t('dash.auth.savePin')}
                </button>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    disabled={resendSeconds > 0 || sendingOtp}
                    onClick={handleSendOtp}
                    className="min-h-11 text-xs font-semibold text-[var(--accent)] disabled:text-[var(--ink-muted)]"
                  >
                    {resendSeconds > 0 ? `${t('dash.auth.resendOtp')} (${resendSeconds}s)` : t('dash.auth.resendOtp')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setView('pin')}
                    className="min-h-11 text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  >
                    {t('dash.auth.backPin')}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
