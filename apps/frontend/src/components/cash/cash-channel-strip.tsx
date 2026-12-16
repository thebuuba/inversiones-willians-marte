'use client';

import { ArrowLeftRight, Banknote, CreditCard, Layers, type LucideIcon } from 'lucide-react';
import type { CashLedgerMovement } from '@/lib/api/cash';
import { formatDop } from '@/lib/currency';
import { cn } from '@/lib/utils';
import type { CashMovementFilter } from './cash-ledger.helpers';
import { Skeleton } from './cash-bento';
import { groupMovementsByMethod } from './cash-utils';

interface CashChannelStripProps {
  movements: CashLedgerMovement[];
  loading: boolean;
  error: string;
  filter: CashMovementFilter;
  onToggleExternal: () => void;
  onRetry: () => void;
}

export function CashChannelStrip({ movements, loading, error, filter, onToggleExternal, onRetry }: CashChannelStripProps) {
  const methods = groupMovementsByMethod(movements);
  const externalMovements = movements.filter((movement) => !movement.affectsBalance);
  const channels: Array<{ label: string; methods: string[]; icon: LucideIcon; tone: string; external?: boolean }> = [
    { label: 'Efectivo en gaveta', methods: ['Efectivo'], icon: Banknote, tone: 'bg-emerald-500/12 text-state-success' },
    { label: 'Transferencias', methods: ['Transferencia'], icon: ArrowLeftRight, tone: 'bg-sky-500/12 text-sky-700 dark:text-sky-300' },
    { label: 'Tarjetas y cheques', methods: ['Tarjeta', 'Cheque'], icon: CreditCard, tone: 'bg-violet-500/12 text-violet-700 dark:text-violet-300' },
    { label: 'Externos (sin cuadre)', methods: [], icon: Layers, tone: 'bg-amber-400/20 text-amber-800 dark:text-amber-300', external: true },
  ];
  const unspecified = methods.find((method) => method.method === 'Sin especificar');

  return (
    <section aria-label="Canales de pago del día" aria-busy={loading}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {channels.map((channel) => {
          const rows = methods.filter((row) => channel.methods.includes(row.method));
          const count = channel.external ? externalMovements.length : rows.reduce((sum, row) => sum + row.count, 0);
          const amount = channel.external ? externalMovements.reduce((sum, movement) => sum + movement.amount, 0) : rows.reduce((sum, row) => sum + row.net, 0);
          const Icon = channel.icon;
          const content = (
            <>
              <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-full', channel.tone)}><Icon aria-hidden="true" className="size-4" /></span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11.5px] font-semibold text-text-secondary" title={channel.label}>{channel.label}</span>
                  {!loading && !error && <span className="shrink-0 text-[10.5px] font-medium tabular-nums text-text-muted">{count} mov.</span>}
                </span>
                {loading ? <Skeleton className="mt-1 h-5 w-24 max-w-full" /> : (
                  <span className="mt-0.5 block truncate text-base font-extrabold tracking-tight tabular-nums text-text-primary" title={error ? 'No disponible' : `${channel.external ? 'Total registrado' : 'Neto del día'}: ${formatDop(amount, { decimals: 2 })}`}>
                    <span className="sr-only">{error ? 'No disponible: ' : `${channel.external ? 'Total registrado' : 'Neto del día'}: `}</span>
                    {error ? '—' : formatDop(amount, { decimals: 2 })}
                  </span>
                )}
              </span>
            </>
          );
          const cardClass = 'flex min-w-0 items-center gap-3 rounded-2xl border border-border-soft/70 bg-card px-3.5 py-2.5 text-left shadow-card transition dark:ring-1 dark:ring-white/5';
          return channel.external ? (
            <button aria-pressed={filter === 'external'} className={cn(cardClass, 'hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-primary', filter === 'external' && 'ring-2 ring-primary dark:ring-2 dark:ring-primary')} key={channel.label} onClick={onToggleExternal} type="button">{content}</button>
          ) : <div className={cardClass} key={channel.label}>{content}</div>;
        })}
      </div>
      {loading && <p className="sr-only" role="status">Cargando canales de pago...</p>}
      {error ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-state-danger" role="alert">
          No se pudieron cargar los canales de pago.
          <button className="rounded-full bg-primary px-3 py-1.5 font-semibold text-text-inverse shadow-action hover:bg-primary-hover" onClick={onRetry} type="button">Reintentar</button>
        </div>
      ) : !loading && unspecified && unspecified.count > 0 && (
        <p className="mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-full bg-surface-subtle px-3 py-1 text-[11px] font-medium tabular-nums text-text-secondary">Sin método especificado: {formatDop(unspecified.net, { decimals: 2 })} netos · {unspecified.count} mov. incluidos en el cierre.</p>
      )}
    </section>
  );
}
