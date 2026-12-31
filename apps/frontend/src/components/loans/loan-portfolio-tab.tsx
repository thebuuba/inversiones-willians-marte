'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowUpRight, FolderOpen } from 'lucide-react';
import { actionMotionClass } from '@/components/ui/visual-system';
import { isNoLateFeePortfolio } from '@inversiones/shared';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { updateLoan, type LoanDetail } from '@/lib/api/loans';
import { getPortfolios, type PortfolioItem } from '@/lib/api/portfolios';
import { invalidateAfterLoanMutation } from '@/lib/cache-invalidation';
import {
  fetchClientCache,
  invalidateClientCache,
  readClientCache,
} from '@/lib/client-cache';
import { useCacheRevalidationVersion } from '@/lib/use-client-cache';
import { toast } from '@/lib/toast';

const PORTFOLIOS_CACHE_KEY = 'portfolios:lite';

function extractApiErrorMessage(cause: unknown): string | null {
  const data = (
    cause as { response?: { data?: { error?: string; message?: string | string[] } } } | null | undefined
  )?.response?.data;
  const maybeMessage = data?.message ?? data?.error;
  if (Array.isArray(maybeMessage)) {
    const joined = maybeMessage
      .filter((item) => typeof item === 'string' && item.trim())
      .join(' ');
    return joined || null;
  }
  if (typeof maybeMessage === 'string' && maybeMessage.trim()) {
    return maybeMessage.trim();
  }
  return null;
}

function PortfolioBadges({
  portfolio,
}: {
  portfolio: {
    name?: string | null;
    description?: string | null;
    defaultPaymentMethod?: string | null;
  } | null;
}) {
  if (!portfolio) return null;
  const noLateFee = isNoLateFeePortfolio(portfolio);
  const paymentMethod = portfolio.defaultPaymentMethod?.trim();
  if (!noLateFee && !paymentMethod) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {paymentMethod && (
        <span className="inline-flex items-center rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-semibold text-primary">
          {paymentMethod}
        </span>
      )}
      {noLateFee && (
        <span className="inline-flex items-center rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-semibold text-primary">
          Fecha fija · Sin mora
        </span>
      )}
    </div>
  );
}

export interface LoanPortfolioTabProps {
  loan: LoanDetail;
  isAdmin: boolean;
  onSaved: () => Promise<void>;
}

export function LoanPortfolioTab({ loan, isAdmin, onSaved }: LoanPortfolioTabProps) {
  const currentPortfolioId = loan.portfolio?.id ?? '';
  const [selectedId, setSelectedId] = useState(currentPortfolioId);
  const [portfolios, setPortfolios] = useState<PortfolioItem[] | null>(
    () => readClientCache<PortfolioItem[]>(PORTFOLIOS_CACHE_KEY)?.data ?? null,
  );
  const [portfolioError, setPortfolioError] = useState(false);
  const [portfolioAttempt, setPortfolioAttempt] = useState(0);
  const portfolioVersion = useCacheRevalidationVersion(PORTFOLIOS_CACHE_KEY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    const cached = readClientCache<PortfolioItem[]>(PORTFOLIOS_CACHE_KEY);
    if (
      portfolioAttempt === 0 &&
      portfolioVersion === 0 &&
      cached &&
      !cached.stale &&
      cached.data.length > 0
    ) {
      queueMicrotask(() => {
        if (active) {
          setPortfolios(cached.data);
          setPortfolioError(false);
        }
      });
      return () => {
        active = false;
      };
    }
    fetchClientCache(PORTFOLIOS_CACHE_KEY, () => getPortfolios({ lite: true }), 60_000)
      .then((items) => {
        if (active) {
          setPortfolios(items);
          setPortfolioError(false);
        }
      })
      .catch(() => {
        if (active) setPortfolioError(true);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, portfolioAttempt, portfolioVersion]);

  const currentPortfolio =
    portfolios?.find((item) => item.id === currentPortfolioId) ?? loan.portfolio ?? null;
  const selectedPortfolio =
    portfolios?.find((item) => item.id === selectedId) ??
    (selectedId && selectedId === currentPortfolioId ? loan.portfolio : null);
  const dirty = selectedId !== currentPortfolioId;

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isAdmin || submitting.current || !dirty) return;
    submitting.current = true;
    setSaving(true);
    setError(null);
    try {
      await updateLoan(loan.id, {
        portfolioId: selectedId || null,
        ...(selectedPortfolio && isNoLateFeePortfolio(selectedPortfolio)
          ? { lateFeeEnabled: false }
          : {}),
      });
      invalidateAfterLoanMutation({
        loanId: loan.id,
        clientId: loan.clientId,
        portfolioId: selectedId || loan.portfolio?.id,
      });
      invalidateClientCache(PORTFOLIOS_CACHE_KEY);
      await onSaved();
      toast.success('Cartera actualizada correctamente.');
    } catch (cause) {
      setError(
        extractApiErrorMessage(cause) ??
          'No se pudo actualizar la cartera. Inténtalo de nuevo.',
      );
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  const options = [
    { value: '', label: 'Sin cartera' },
    ...(currentPortfolioId &&
    loan.portfolio &&
    !portfolios?.some((item) => item.id === currentPortfolioId)
      ? [{ value: currentPortfolioId, label: loan.portfolio.name }]
      : []),
    ...(portfolios ?? []).map((item) => ({ value: item.id, label: item.name })),
  ];

  return (
    <div className="space-y-6">
      <section
        aria-labelledby="loan-current-portfolio-title"
        className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
              <FolderOpen className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="loan-current-portfolio-title"
                className="text-[15px] font-bold text-text-primary"
              >
                Cartera actual
              </h2>
              <p className="mt-0.5 break-words text-sm font-semibold text-text-secondary">
                {loan.portfolio?.name ?? 'Sin cartera asignada'}
              </p>
            </div>
          </div>
          {loan.portfolio?.id && (
            <Link
              href={`/carteras/${encodeURIComponent(loan.portfolio.id)}`}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full bg-primary-soft px-4 py-2 text-sm font-semibold text-primary hover:bg-action-primary hover:text-action-foreground ${actionMotionClass}`}
            >
              Abrir cartera
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>
        <div className="mt-3">
          <PortfolioBadges portfolio={currentPortfolio} />
        </div>
      </section>

      {isAdmin && (
        <section
          aria-labelledby="loan-change-portfolio-title"
          className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
        >
          <h2
            id="loan-change-portfolio-title"
            className="text-[15px] font-bold text-text-primary"
          >
            Cambiar cartera
          </h2>

          {portfolioError ? (
            <div
              role="alert"
              className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-state-danger-bg px-4 py-3 text-sm text-state-danger"
            >
              No se pudieron cargar las carteras.
              <button
                type="button"
                className={`inline-flex min-h-10 items-center justify-center rounded-full bg-card px-4 py-2 text-xs font-semibold text-text-primary ${actionMotionClass}`}
                onClick={() => {
                  invalidateClientCache(PORTFOLIOS_CACHE_KEY);
                  setPortfolioError(false);
                  setPortfolios(null);
                  setPortfolioAttempt((attempt) => attempt + 1);
                }}
              >
                Reintentar
              </button>
            </div>
          ) : portfolios === null ? (
            <div role="status" aria-label="Cargando carteras" aria-busy="true" className="mt-4 space-y-3">
              <SkeletonBone className="h-4 w-36 max-w-full" />
              <div className="flex flex-wrap gap-2">
                <SkeletonBone className="h-9 w-28" />
                <SkeletonBone className="h-9 w-32" />
                <SkeletonBone className="h-9 w-24" />
              </div>
            </div>
          ) : (
            <form onSubmit={handleSave} aria-busy={saving} className="mt-4 space-y-4">
              <fieldset disabled={saving} className="min-w-0 space-y-4">
                {portfolios.length === 0 ? (
                  <p className="rounded-2xl bg-surface-subtle px-4 py-5 text-center text-xs text-text-muted">
                    No hay carteras disponibles.
                  </p>
                ) : null}
                <div>
                  <p className="mb-2 text-[13px] font-semibold text-text-secondary">
                    Seleccionar cartera
                  </p>
                  <div role="group" aria-label="Seleccionar cartera" className="flex flex-wrap gap-2">
                    {options.map((option) => {
                      const active = selectedId === option.value;
                      return (
                        <button
                          key={option.value || 'none'}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setSelectedId(option.value);
                            setError(null);
                          }}
                          className={`min-h-11 max-w-full break-words rounded-full border px-4 py-2 text-sm font-semibold ${actionMotionClass} ${
                            active
                              ? 'border-transparent bg-action-primary text-action-foreground shadow-action'
                              : 'border-border-soft bg-surface-subtle text-text-secondary hover:border-primary hover:text-primary'
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-3">
                    <PortfolioBadges portfolio={selectedId ? selectedPortfolio : null} />
                  </div>
                </div>
              </fieldset>

              {error && (
                <p
                  role="alert"
                  className="rounded-2xl bg-state-danger-bg px-4 py-3 text-sm text-state-danger"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={saving || !dirty}
                className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-action-primary px-5 py-2.5 text-sm font-semibold text-action-foreground shadow-action hover:bg-action-primary-hover disabled:opacity-50 ${actionMotionClass}`}
              >
                {saving ? 'Guardando…' : 'Guardar cartera'}
              </button>
            </form>
          )}

        </section>
      )}
    </div>
  );
}
