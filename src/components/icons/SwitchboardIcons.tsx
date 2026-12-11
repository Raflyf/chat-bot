import React from 'react';

interface IconProps {
  className?: string;
}

export function RelayMark({ className = 'w-7 h-7' }: IconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="2" y="4" width="28" height="3.5" rx="1" fill="currentColor" opacity="1" />
      <rect x="2" y="10" width="23" height="3.5" rx="1" fill="currentColor" opacity="0.78" />
      <rect x="2" y="16" width="18" height="3.5" rx="1" fill="currentColor" opacity="0.56" />
      <rect x="2" y="22" width="13" height="3.5" rx="1" fill="currentColor" opacity="0.36" />
      <circle cx="26.5" cy="23.5" r="3.5" fill="var(--accent)" />
    </svg>
  );
}

export function WhatsAppCarrierIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square" aria-hidden="true" className={className}>
      <path d="M4 19.5L5.4 15.2A8 8 0 1 1 8.8 18.6L4 19.5Z" />
      <path d="M9.5 9.2c.4 1.6 1.8 3.4 3.8 4.4.8.4 1.5.2 2-.4l.8.6c.4.3.4.9 0 1.4-.7.8-1.9 1-3.1.5-2.6-1-4.7-3.1-5.6-5.7-.4-1.2 0-2.3.8-2.9.5-.4 1-.3 1.3.1l.6.9c.3.4.2 1-.6 1.1z" />
    </svg>
  );
}

export function TelegramCarrierIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M21 4L3.5 11.2l5.6 2.1L18.5 6.8l-6.7 8.1-.4 4.6 3.5-3 4 2.8L21 4Z" />
    </svg>
  );
}

export function ThemeSunIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.5M12 19v2.5M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M2.5 12H5M19 12h2.5M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
    </svg>
  );
}

export function ThemeMoonIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
    </svg>
  );
}

export function GlobeLangIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a13.5 13.5 0 0 1 3.6 9A13.5 13.5 0 0 1 12 21a13.5 13.5 0 0 1-3.6-9A13.5 13.5 0 0 1 12 3Z" />
    </svg>
  );
}

export function ShieldGateIcon({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M12 2.5l7.5 3.2v5.8c0 4.8-3.2 8.7-7.5 10-4.3-1.3-7.5-5.2-7.5-10V5.7L12 2.5Z" />
      <path d="M9 12l2.1 2.1L15.4 9.8" />
    </svg>
  );
}

export function RefreshSpinIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M20 12a8 8 0 1 1-2.3-5.6" />
      <path d="M20 4v4.5h-4.5" />
    </svg>
  );
}

export function AnimatedCheckIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M4.5 12.5l4.8 4.8L19.5 7" className="t-check-path" />
    </svg>
  );
}

export function ChevronFlipIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M4 6l4 4 4-4" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
