'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Banknote,
  CalendarClock,
  CheckCircle2,
  MessageCircle,
  Phone,
  RefreshCw,
  X,
} from 'lucide-react';
import type {
  CollectionChannel,
  CollectionResult,
  CreateCollectionInteractionDto,
} from '@inversiones/shared';
import { createCollectionInteraction } from '@/lib/api/collection-interactions';
import { getCollectionPriorities, type CollectionPriority } from '@/lib/api/dashboard';
import { formatDop } from '@/lib/currency';
import { useClientCache } from '@/lib/use-client-cache';
import { cn } from '@/lib/utils';

const levelStyles = {
  URGENT: { label: 'Urgente', className: 'bg-state-danger-bg text-state-danger' },
  HIGH: { label: 'Alta', className: 'bg-state-warning-bg text-state-warning' },
  MEDIUM: { label: 'Media', className: 'bg-state-info-bg text-state-info' },
} as const;

const channelOptions: Array<{ value: CollectionChannel; label: string }> = [
  { value: 'CALL', label: 'Llamada' },
  { value: 'WHATSAPP', label: 'WhatsApp' },
  { value: 'VISIT', label: 'Visita' },
  { value: 'SMS', label: 'SMS' },
  { value: 'EMAIL', label: 'Correo' },
  { value: 'OTHER', label: 'Otro' },
];

const resultOptions: Array<{ value: CollectionResult; label: string }> = [
  { value: 'CONTACTED', label: 'Contactado' },
  { value: 'NO_ANSWER', label: 'No contestó' },
  { value: 'WRONG_NUMBER', label: 'Número equivocado' },
  { value: 'PAYMENT_PROMISE', label: 'Promesa de pago' },
  { value: 'EXTENSION_REQUEST', label: 'Solicita prórroga' },
  { value: 'DISPUTE', label: 'En disputa' },
  { value: 'REFUSED', label: 'Rechazó pago' },
  { value: 'OTHER', label: 'Otro' },
];

const inputClass =
  'mt-1.5 h-11 w-full rounded-xl border border-border-strong-ui bg-card px-3 text-sm text-text-primary outline-none focus-visible:border-primary';

function whatsappLink(phone: string) {
  const digits = phone.replace(/[^\d]/g, '');
  return digits ? `https://wa.me/${digits}` : '';
}

function ContactDialog({
  priority,
  onClose,
  onSaved,
}: {
  priority: CollectionPriority;
  onClose: () => void;
  onSaved: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [channel, setChannel] = useState<CollectionChannel>('CALL');
  const [result, setResult] = useState<CollectionResult>('CONTACTED');
  const [notes, setNotes] = useState('');
  const [nextDate, setNextDate] = useState('');
  const [nextTime, setNextTime] = useState('');
  const [promiseAmount, setPromiseAmount] = useState('');
  const [promiseDate, setPromiseDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (notes.trim().length < 3) {
      setError('Describe brevemente el resultado del contacto.');
      return;
    }
    if (result === 'PAYMENT_PROMISE' && (!promiseAmount || !promiseDate)) {
      setError('Indica el monto y la fecha de la promesa de pago.');
      return;
    }
    setSaving(true);
    setError('');
    const dto: CreateCollectionInteractionDto = {
      clientId: priority.clientId,
      loanId: priority.loanId,
      channel,
      result,
      notes: notes.trim(),
      nextFollowUpDate: nextDate || undefined,
      nextFollowUpTime: nextDate && nextTime ? nextTime : undefined,
      promiseAmount:
        result === 'PAYMENT_PROMISE' && promiseAmount ? Number(promiseAmount) : undefined,
      promiseDate: result === 'PAYMENT_PROMISE' && promiseDate ? promiseDate : undefined,
    };
    try {
      await createCollectionInteraction(dto);
      onSaved();
      onClose();
    } catch {
      setError('No se pudo registrar el contacto. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <motion.dialog
      ref={dialogRef}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.16 }}
      aria-labelledby="contact-dialog-title"
      onCancel={(event) => {
        if (saving) event.preventDefault();
        else onClose();
      }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-[20px] border border-border-soft bg-card p-6 text-text-primary shadow-modal backdrop:bg-black/40"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="contact-dialog-title" className="text-lg font-bold">
            Registrar contacto
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            {priority.clientName} · Préstamo #{priority.loanNumber}
          </p>
        </div>
        <button
          type="button"
          aria-label="Cerrar"
          disabled={saving}
          onClick={onClose}
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-subtle disabled:opacity-50"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <form className="mt-5 space-y-3" onSubmit={submit}>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs font-semibold text-text-secondary">
            Canal
            <select
              className={inputClass}
              value={channel}
              onChange={(event) => setChannel(event.target.value as CollectionChannel)}
            >
              {channelOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-semibold text-text-secondary">
            Resultado
            <select
              className={inputClass}
              value={result}
              onChange={(event) => setResult(event.target.value as CollectionResult)}
            >
              {resultOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block text-xs font-semibold text-text-secondary">
          Notas
          <textarea
            className="mt-1.5 min-h-20 w-full resize-none rounded-xl border border-border-strong-ui bg-card px-3 py-2.5 text-sm outline-none focus-visible:border-primary"
            onChange={(event) => setNotes(event.target.value)}
            placeholder="¿Qué se conversó con el cliente?"
            value={notes}
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs font-semibold text-text-secondary">
            Próximo seguimiento
            <input
              className={inputClass}
              type="date"
              value={nextDate}
              onChange={(event) => setNextDate(event.target.value)}
            />
          </label>
          <label className="block text-xs font-semibold text-text-secondary">
            Hora
            <input
              className={inputClass}
              disabled={!nextDate}
              type="time"
              value={nextTime}
              onChange={(event) => setNextTime(event.target.value)}
            />
          </label>
        </div>

        <AnimatePresence initial={false}>
          {result === 'PAYMENT_PROMISE' ? (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="grid grid-cols-2 gap-3 overflow-hidden"
            >
              <label className="block text-xs font-semibold text-text-secondary">
                Monto prometido
                <input
                  className={cn(inputClass, 'tabular-nums')}
                  inputMode="decimal"
                  placeholder="0.00"
                  value={promiseAmount}
                  onChange={(event) => setPromiseAmount(event.target.value)}
                />
              </label>
              <label className="block text-xs font-semibold text-text-secondary">
                Fecha de pago
                <input
                  className={inputClass}
                  type="date"
                  value={promiseDate}
                  onChange={(event) => setPromiseDate(event.target.value)}
                />
              </label>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {error ? (
          <p
            role="alert"
            className="rounded-xl bg-state-danger-bg px-3 py-2 text-xs font-semibold text-state-danger"
          >
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="h-10 rounded-xl border border-border-strong-ui px-4 text-sm font-semibold text-text-secondary disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-10 rounded-xl bg-text-primary px-5 text-sm font-semibold text-text-inverse disabled:opacity-50"
          >
            {saving ? 'Guardando...' : 'Guardar contacto'}
          </button>
        </div>
      </form>
    </motion.dialog>
  );
}

export function CollectionFollowUpPanel({
  embedded = false,
  onCountChange,
}: {
  embedded?: boolean;
  onCountChange?: (summary: { count: number; totalOverdue: number }) => void;
}) {
  const { data, loading, error, retry } = useClientCache(
    'agenda:collection-priorities',
    getCollectionPriorities,
    30_000,
    'No se pudieron cargar los seguimientos de cobranza',
  );
  const [selected, setSelected] = useState<CollectionPriority | null>(null);
  const [levelFilter, setLevelFilter] = useState<'ALL' | 'URGENT' | 'HIGH' | 'MEDIUM'>('ALL');

  const allPriorities = useMemo(
    () =>
      [...(data ?? [])]
        .filter((item) => item.daysOverdue > 0 || item.level === 'URGENT')
        .sort((a, b) => b.score - a.score),
    [data],
  );

  const totalOverdue = useMemo(
    () => allPriorities.reduce((sum, item) => sum + Number(item.overdueAmount || 0), 0),
    [allPriorities],
  );

  useEffect(() => {
    onCountChange?.({ count: allPriorities.length, totalOverdue });
  }, [allPriorities.length, totalOverdue, onCountChange]);

  const priorities = useMemo(
    () =>
      (levelFilter === 'ALL'
        ? allPriorities
        : allPriorities.filter((item) => item.level === levelFilter)
      ).slice(0, 10),
    [allPriorities, levelFilter],
  );

  const initialLoading = loading && !data;

  const content = (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1 rounded-full bg-surface-subtle p-1">
          {(
            [
              { key: 'ALL', label: `Todos (${allPriorities.length})` },
              {
                key: 'URGENT',
                label: `Urgente (${allPriorities.filter((i) => i.level === 'URGENT').length})`,
              },
              {
                key: 'HIGH',
                label: `Alta (${allPriorities.filter((i) => i.level === 'HIGH').length})`,
              },
              {
                key: 'MEDIUM',
                label: `Media (${allPriorities.filter((i) => i.level === 'MEDIUM').length})`,
              },
            ] as const
          ).map((pill) => (
            <button
              key={pill.key}
              type="button"
              onClick={() => setLevelFilter(pill.key)}
              className={cn(
                'h-7 rounded-full px-3 text-xs font-semibold transition tabular-nums',
                levelFilter === pill.key
                  ? 'bg-text-primary text-text-inverse shadow-card'
                  : 'text-text-secondary hover:text-text-primary',
              )}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={retry}
          className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-surface-subtle px-3 text-xs font-semibold text-text-secondary transition hover:text-text-primary"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Actualizar
        </button>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-state-danger-bg p-4 text-sm font-semibold text-state-danger"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={retry}
            className="h-9 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse"
          >
            Reintentar
          </button>
        </div>
      ) : initialLoading ? (
        <div className="space-y-3" role="status">
          <span className="sr-only">Cargando seguimientos...</span>
          {[0, 1, 2, 3].map((row) => (
            <div className="h-16 animate-pulse rounded-xl bg-surface-muted-ui" key={row} />
          ))}
        </div>
      ) : priorities.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl bg-surface-subtle px-4 py-12 text-center">
          <CheckCircle2 className="h-7 w-7 text-primary" />
          <p className="text-sm font-semibold">Sin cobros pendientes en este nivel</p>
          <p className="text-xs text-text-secondary">
            No hay préstamos vencidos que requieran seguimiento ahora mismo.
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {priorities.map((priority) => {
            const level = levelStyles[priority.level];
            const wa = priority.phone ? whatsappLink(priority.phone) : '';
            return (
              <li
                key={priority.loanId}
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-border-soft bg-surface-subtle/70 p-3.5 transition hover:border-border-strong-ui sm:flex-nowrap"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/prestamos/${priority.loanId}`}
                      className="truncate text-sm font-bold text-text-primary hover:text-primary"
                    >
                      {priority.clientName}
                    </Link>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide',
                        level.className,
                      )}
                    >
                      {level.label}
                    </span>
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-text-secondary">
                    <span className="font-semibold text-text-primary tabular-nums">
                      {formatDop(priority.overdueAmount, { space: true })}
                    </span>
                    <span className="inline-flex items-center gap-1 text-state-danger tabular-nums">
                      <AlertTriangle className="h-3 w-3" />
                      {priority.daysOverdue}d atraso
                    </span>
                    <span className="truncate text-text-muted tabular-nums">
                      Préstamo #{priority.loanNumber}
                    </span>
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {priority.phone ? (
                    <>
                      <a
                        href={`tel:${priority.phone}`}
                        aria-label={`Llamar a ${priority.clientName}`}
                        className="flex h-8 w-8 items-center justify-center rounded-xl border border-border-soft bg-card text-text-secondary transition hover:text-primary"
                      >
                        <Phone className="h-3.5 w-3.5" />
                      </a>
                      {wa ? (
                        <a
                          href={wa}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`WhatsApp a ${priority.clientName}`}
                          className="flex h-8 w-8 items-center justify-center rounded-xl border border-border-soft bg-card text-text-secondary transition hover:text-primary"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                        </a>
                      ) : null}
                    </>
                  ) : null}
                  <Link
                    href={`/prestamos/cobrar?loanId=${priority.loanId}`}
                    className="inline-flex h-8 items-center gap-1 rounded-xl border border-primary/25 bg-primary-soft px-2.5 text-xs font-semibold text-primary transition hover:opacity-90"
                  >
                    <Banknote className="h-3.5 w-3.5" />
                    Cobrar
                  </Link>
                  <button
                    type="button"
                    onClick={() => setSelected(priority)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-text-primary px-3 text-xs font-semibold text-text-inverse transition hover:opacity-90"
                  >
                    <CalendarClock className="h-3.5 w-3.5" />
                    Registrar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {selected ? (
        <ContactDialog priority={selected} onClose={() => setSelected(null)} onSaved={retry} />
      ) : null}
    </>
  );

  if (embedded) return <div>{content}</div>;

  return (
    <section
      aria-labelledby="follow-up-title"
      className="rounded-[20px] border border-border-soft bg-card p-5 shadow-card"
    >
      <header className="mb-4">
        <h2 id="follow-up-title" className="text-base font-bold">
          Seguimiento de cobranza
        </h2>
        <p className="text-xs text-text-secondary">Clientes con mayor prioridad de contacto.</p>
      </header>
      {content}
    </section>
  );
}
