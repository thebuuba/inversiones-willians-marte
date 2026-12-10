'use client';

import Link from 'next/link';
import {
  Banknote,
  Calculator,
  Landmark,
  Plus,
  UserRoundPlus,
  Wallet,
} from 'lucide-react';
import type { CashLedgerDay } from '@/lib/api/cash';
import { BentoCard, getInitials, money } from './bento-ui';

interface QuickCollectItem {
  loanId: string;
  name: string;
  amount?: number;
}

interface CajaAccionesProps {
  loading: boolean;
  portfolioBalance: number;
  totalContracted: number;
  cash: CashLedgerDay | null;
  cashLoading?: boolean;
  cashError?: string | null;
  onRetryCash?: () => void;
  quickCollect: QuickCollectItem[];
}

const quickActions = [
  { label: 'Cobrar', href: '/prestamos/cobrar', icon: Banknote },
  { label: 'Prestar', href: '/prestamos/nuevo', icon: Landmark },
  { label: 'Cliente', href: '/clientes/nuevo', icon: UserRoundPlus },
  { label: 'Caja', href: '/caja', icon: Wallet },
  { label: 'Simular', href: '/simulador', icon: Calculator },
] as const;

export function CajaAcciones({
  loading,
  portfolioBalance,
  totalContracted,
  cash,
  cashLoading = false,
  cashError = null,
  onRetryCash,
  quickCollect,
}: CajaAccionesProps) {
  const cashBalance = cash?.totals.balance ?? 0;
  const cashIn = cash?.totals.income ?? 0;
  const cashOut = cash?.totals.expense ?? 0;
  const cashUnavailable = Boolean(cashError && !cash);

  return (
    <BentoCard className="p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text-primary">
            Capital y caja
          </h2>
          <p className="mt-0.5 text-xs text-text-muted">Acciones rápidas</p>
        </div>
        <Link
          href="/caja"
          className="inline-flex h-8 items-center gap-1 rounded-full border border-border-soft bg-surface-subtle px-3 text-xs font-semibold text-text-primary transition hover:bg-card"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Caja
        </Link>
      </div>

      {/* Iconic ACRU Lime Gradient Card */}
      <div className="iwm-cash-card-gradient mt-3.5 rounded-2xl p-4 text-white">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/85">
            Capital en circulación
          </p>
          <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10.5px] font-semibold">
            IWM
          </span>
        </div>

        {loading ? (
          <div className="mt-2 h-8 w-36 animate-pulse rounded-lg bg-white/25" />
        ) : (
          <p className="mt-1 text-[27px] font-bold leading-tight tracking-[-0.03em] tabular-nums">
            {money(portfolioBalance)}
          </p>
        )}

        <div className="mt-3.5 grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-black/15 px-3 py-2">
            <p className="text-[10.5px] text-white/80">Contratado</p>
            <p className="mt-0.5 text-xs font-bold tabular-nums">{money(totalContracted)}</p>
          </div>
          <div className="rounded-xl bg-black/15 px-3 py-2">
            <p className="text-[10.5px] text-white/80">
              {cashUnavailable
                ? 'Caja hoy'
                : cashBalance !== 0
                  ? 'Caja hoy'
                  : 'Flujo caja hoy'}
            </p>
            {cashLoading && !cash ? (
              <div className="mt-1 h-4 w-16 animate-pulse rounded bg-white/25" />
            ) : cashUnavailable ? (
              <div className="mt-0.5 flex items-center gap-1.5">
                <span className="text-xs font-bold text-white/90">Sin datos</span>
                {onRetryCash ? (
                  <button
                    type="button"
                    onClick={onRetryCash}
                    className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-semibold text-white underline-offset-2 hover:bg-white/30"
                  >
                    Reintentar
                  </button>
                ) : null}
              </div>
            ) : (
              <p className="mt-0.5 text-xs font-bold tabular-nums">
                {cashBalance !== 0
                  ? money(cashBalance)
                  : cashIn > 0 || cashOut > 0
                    ? `+${money(cashIn)}`
                    : money(0)}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* 5 Iconic Squircle Quick Actions */}
      <div className="mt-3.5 grid grid-cols-5 gap-1.5">
        {quickActions.map((action) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.label}
              href={action.href}
              className="flex flex-col items-center gap-1.5 rounded-xl border border-border-soft bg-surface-subtle py-2.5 text-center transition hover:border-border-strong-ui hover:bg-card"
            >
              <Icon className="h-4 w-4 text-text-primary" aria-hidden="true" />
              <span className="text-[10.5px] font-semibold text-text-primary">{action.label}</span>
            </Link>
          );
        })}
      </div>

      {/* Iconic Quick Collect Avatar Strip */}
      <div className="mt-4 border-t border-border-soft pt-3.5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-text-primary">Cobro rápido</p>
          <Link href="/agenda" className="text-[11px] font-semibold text-primary hover:underline">
            Ver cola
          </Link>
        </div>
        {quickCollect.length === 0 ? (
          <p className="mt-2 text-xs text-text-muted">Sin cobros prioritarios hoy.</p>
        ) : (
          <div className="mt-2.5 grid grid-cols-5 gap-2">
            {quickCollect.slice(0, 5).map((person) => {
              const firstName = person.name.trim().split(/\s+/)[0] ?? person.name;
              return (
                <Link
                  key={person.loanId}
                  href={`/prestamos/cobrar?loanId=${person.loanId}`}
                  title={
                    person.amount
                      ? `Cobrar a ${person.name} (${money(person.amount)})`
                      : `Cobrar a ${person.name}`
                  }
                  className="group flex flex-col items-center gap-1 text-center"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary ring-2 ring-transparent transition group-hover:ring-accent-lime">
                    {getInitials(person.name)}
                  </span>
                  <span className="w-full truncate text-[11px] font-medium text-text-secondary group-hover:text-text-primary">
                    {firstName}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </BentoCard>
  );
}
