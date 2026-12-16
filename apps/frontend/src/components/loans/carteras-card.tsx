'use client';

import { useEffect, useRef, useState } from 'react';
import { AxiosError } from 'axios';
import { Check, FolderOpen, Plus, X } from 'lucide-react';
import { isNoLateFeePortfolio } from '@inversiones/shared';
import { fetchClientCache, readClientCache } from '@/lib/client-cache';
import { getPortfolios, createPortfolio, type PortfolioItem } from '@/lib/api/portfolios';

const PORTFOLIOS_CACHE_KEY = 'portfolios:with-loans';
const PORTFOLIOS_CACHE_TTL = 30_000;

const PRESET_COLORS = [
  '#139666',
  '#FFD23D',
  '#EF4444',
  '#EE8FAF',
  '#74CDB0',
  '#D78138',
  '#0D7D55',
  '#F97316',
];

function getRequestErrorMessage(error: unknown, fallback: string): string {
  const axiosError = error as AxiosError<{ error?: string; message?: string | string[] }>;
  const message = axiosError.response?.data?.message ?? axiosError.response?.data?.error;
  if (!message) return fallback;
  return Array.isArray(message) ? message.join(' ') : message;
}

export function CarterasCard({
  selectedPortfolioId,
  onSelectPortfolio,
}: {
  selectedPortfolioId: string | null;
  onSelectPortfolio: (id: string | null, portfolio?: PortfolioItem | null) => void;
}) {
  const initiallySelected = selectedPortfolioId !== null;
  const [active, setActive] = useState(initiallySelected);
  const [portfolios, setPortfolios] = useState<PortfolioItem[]>(() => {
    if (!initiallySelected) return [];
    return readClientCache<PortfolioItem[]>(PORTFOLIOS_CACHE_KEY)?.data ?? [];
  });
  const [loading, setLoading] = useState(() => {
    if (!initiallySelected) return false;
    return !readClientCache<PortfolioItem[]>(PORTFOLIOS_CACHE_KEY);
  });
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(PRESET_COLORS[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const initialPortfolioIdRef = useRef(selectedPortfolioId);
  const onSelectPortfolioRef = useRef(onSelectPortfolio);

  useEffect(() => {
    onSelectPortfolioRef.current = onSelectPortfolio;
  }, [onSelectPortfolio]);

  useEffect(() => {
    if (creating) inputRef.current?.focus();
  }, [creating]);

  useEffect(() => {
    if (!initialPortfolioIdRef.current) return;
    let cancelled = false;

    fetchClientCache(PORTFOLIOS_CACHE_KEY, getPortfolios, PORTFOLIOS_CACHE_TTL)
      .then((items) => {
        if (cancelled) return;
        setPortfolios(items);
        setLoading(false);
        const found = items.find((item) => item.id === initialPortfolioIdRef.current);
        if (found) onSelectPortfolioRef.current(found.id, found);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoading(false);
        setError(getRequestErrorMessage(err, 'Error al cargar carteras'));
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function loadPortfolios() {
    setError('');
    setLoading(true);
    fetchClientCache(PORTFOLIOS_CACHE_KEY, getPortfolios, PORTFOLIOS_CACHE_TTL)
      .then((items) => {
        setPortfolios(items);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setLoading(false);
        setError(getRequestErrorMessage(err, 'Error al cargar carteras'));
      });
  }

  function handleToggle() {
    if (active) {
      setActive(false);
      setError('');
      onSelectPortfolio(null);
      return;
    }

    setActive(true);
    setError('');
    const cached = readClientCache<PortfolioItem[]>(PORTFOLIOS_CACHE_KEY);
    if (cached?.data) {
      setPortfolios(cached.data);
      setLoading(false);
    } else {
      setLoading(true);
    }

    fetchClientCache(PORTFOLIOS_CACHE_KEY, getPortfolios, PORTFOLIOS_CACHE_TTL)
      .then((items) => {
        setPortfolios(items);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setLoading(false);
        setError(getRequestErrorMessage(err, 'Error al cargar carteras'));
      });
  }

  async function handleCreate() {
    const name = newName.trim();
    if (!name || name.length < 2) return;
    setSaving(true);
    setError('');
    try {
      const created = await createPortfolio({ name, color: newColor });
      setPortfolios((prev) => [created, ...prev]);
      onSelectPortfolio(created.id, created);
      setCreating(false);
      setNewName('');
      setNewColor(PRESET_COLORS[0]);
    } catch (err) {
      setError(getRequestErrorMessage(err, 'Error al crear cartera'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="flex h-full flex-col justify-between gap-4 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
      <header className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-violet-500/15 text-violet-600 dark:text-violet-300">
          <FolderOpen className="size-5" aria-hidden="true" />
        </span>
        <h2 className="flex-1 text-[15px] font-bold">Cartera</h2>
        <label className="flex cursor-pointer items-center gap-2 rounded-full bg-surface-subtle px-3 py-1.5 text-xs font-bold text-text-secondary transition hover:text-text-primary">
          <input
            type="checkbox"
            className="size-4 rounded border-primary-border text-primary accent-primary"
            checked={active}
            onChange={handleToggle}
          />
          Asignar a cartera
        </label>
      </header>

      {active && (
        <div className="space-y-3">
          {error && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-xl border border-state-danger/20 bg-state-danger-bg px-3 py-2 text-xs font-semibold text-state-danger"
            >
              <span>{error}</span>
              {!loading && portfolios.length === 0 && (
                <button
                  type="button"
                  className="shrink-0 underline focus-visible:outline-2 focus-visible:outline-state-danger"
                  onClick={loadPortfolios}
                >
                  Reintentar
                </button>
              )}
            </div>
          )}

          {loading && portfolios.length === 0 ? (
            <div role="status" aria-label="Cargando carteras" className="space-y-2">
              <div className="h-[52px] animate-pulse rounded-2xl bg-surface-subtle" />
              <div className="h-[52px] animate-pulse rounded-2xl bg-surface-subtle" />
            </div>
          ) : creating ? (
            <div className="space-y-3 rounded-xl bg-surface-subtle p-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-text-secondary">Nombre</span>
                <input
                  ref={inputRef}
                  className="h-10 w-full rounded-xl border border-border-soft bg-card px-3 text-sm font-medium text-text-primary outline-none transition focus:border-primary focus:ring-2 focus:ring-primary-soft"
                  placeholder="Ej. Cartera Personal"
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void handleCreate();
                    if (event.key === 'Escape') {
                      setCreating(false);
                      setError('');
                    }
                  }}
                />
              </label>
              <div>
                <span className="mb-1.5 block text-xs font-bold text-text-secondary">Color</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {PRESET_COLORS.map((color, index) => (
                    <button
                      key={color}
                      type="button"
                      aria-label={`Color ${index + 1}`}
                      aria-pressed={newColor === color}
                      className={`size-7 rounded-full border-2 transition ${
                        newColor === color
                          ? 'scale-110 border-primary ring-2 ring-primary-soft'
                          : 'border-transparent hover:scale-105'
                      }`}
                      style={{ backgroundColor: color }}
                      onClick={() => setNewColor(color)}
                    />
                  ))}
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full border border-border-soft bg-card text-xs font-bold text-text-secondary transition hover:border-primary/40 hover:text-text-primary focus-visible:outline-2 focus-visible:outline-primary"
                  onClick={() => {
                    setCreating(false);
                    setError('');
                  }}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Cancelar
                </button>
                <button
                  type="button"
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary text-xs font-bold text-white transition hover:bg-primary-hover disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-primary"
                  disabled={newName.trim().length < 2 || saving}
                  onClick={() => void handleCreate()}
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  {saving ? 'Creando...' : 'Crear'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {portfolios.length === 0 ? (
                !(error && portfolios.length === 0) && (
                  <p className="rounded-2xl border border-dashed border-border-soft bg-surface-subtle/40 px-3.5 py-4 text-center text-xs font-medium text-text-secondary">
                    No hay carteras creadas
                  </p>
                )
              ) : (
                <div className="space-y-2">
                  {portfolios.map((p) => {
                    const selected = selectedPortfolioId === p.id;
                    const noLateFee = Boolean(p.noLateFee) || isNoLateFeePortfolio(p);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={selected}
                        className={`flex w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition focus-visible:outline-2 focus-visible:outline-primary ${
                          selected
                            ? 'border-primary bg-primary-soft/60 text-primary'
                            : 'border-border-soft bg-surface-subtle/60 text-text-primary hover:border-primary/40'
                        }`}
                        onClick={() => onSelectPortfolio(p.id, p)}
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-full"
                          style={{ backgroundColor: p.color }}
                        />
                        <span className="min-w-0 flex-1 truncate text-sm font-bold">
                          {p.name}
                        </span>
                        {noLateFee && (
                          <span className="shrink-0 rounded-full bg-violet-500/12 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:text-violet-300">
                            Sin mora
                          </span>
                        )}
                        <span
                          className={`shrink-0 text-xs font-semibold tabular-nums ${
                            selected ? 'text-primary' : 'text-text-secondary'
                          }`}
                        >
                          {p._count.loans}
                        </span>
                        {selected && (
                          <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {error && portfolios.length === 0 && (
                <p className="text-xs font-medium text-state-danger">
                  No se pudieron cargar las carteras.
                </p>
              )}

              <button
                type="button"
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-full border border-dashed border-primary/40 bg-primary-soft/40 text-xs font-bold text-primary transition hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-primary"
                onClick={() => {
                  setCreating(true);
                  setError('');
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Nueva cartera
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
