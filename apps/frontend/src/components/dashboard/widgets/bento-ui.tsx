import type { ReactNode } from 'react';
import { formatDop } from '@/lib/currency';

export const SERIES = {
  lime: '#82C944',
  limeDark: '#1F7A2E',
  interest: '#E3DF4E',
  outflow: '#F5A25D',
  danger: '#E5484D',
  muted: '#EBEDF0',
  slate: '#94A3B8',
} as const;

export function money(value: number, decimals = 0) {
  return formatDop(value, { decimals });
}

export function compactMoney(value: number) {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) {
    return `RD$${(value / 1_000_000).toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    return `RD$${Math.round(value / 1_000)}k`;
  }
  return formatDop(value, { decimals: 0 });
}

export function BentoCard({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-[20px] border border-border-soft bg-card shadow-card transition-colors ${className}`}
    >
      {children}
    </section>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-xl bg-surface-muted-ui ${className}`}
    />
  );
}

export function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function sanitizeWhatsappPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10) return null;
  if (digits.length === 10 && /^(809|829|849)/.test(digits)) return `1${digits}`;
  return digits;
}
