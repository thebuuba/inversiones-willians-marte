'use client';

import { invalidateAfterPortfolioMutation } from '@/lib/cache-invalidation';

import { useEffect, useRef, useState } from 'react';
import { AxiosError } from 'axios';
import { Check, FolderOpen, Plus, X } from 'lucide-react';
import { actionMotionClass } from '@/components/ui/visual-system';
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
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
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
    let active = true;
    const cached = readClientCache<PortfolioItem[]>(PORTFOLIOS_CACHE_KEY);
    if (cached && !cached.stale) {
      const found = cached.data.find((item) => item.id === initialPortfolioIdRef.current);
      if (found) onSelectPortfolioRef.current(found.id, found);
      return;
    }

    fetchClientCache(PORTFOLIOS_CACHE_KEY, getPortfolios, PORTFOLIOS_CACHE_TTL)
      .then((items) => {
        if (!active) return;
        setPortfolios(items);
        setLoading(false);
        const found = items.find((item) => item.id === initialPortfolioIdRef.current);
        if (found) onSelectPortfolioRef.current(found.id, found);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoading(false);
        setError(getRequestErrorMessage(err, 'Error al cargar carteras'));
      });

    return () => {
      active = false;
    };
  }, []);

  function loadPortfolios() {
    setError('');
    const cached = readClientCache<PortfolioItem[]>(PORTFOLIOS_CACHE_KEY);
    if (cached && !cached.stale) {
      setPortfolios(cached.data);
      setLoading(false);
      return;
    }
    setLoading(!cached);
    fetchClientCache(PORTFOLIOS_CACHE_KEY, getPortfolios, PORTFOLIOS_CACHE_TTL)
      .then((items) => {
        if (!mountedRef.current) return;
        setPortfolios(items);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!mountedRef.current) return;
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

    if (cached && !cached.stale) return;

    fetchClientCache(PORTFOLIOS_CACHE_KEY, getPortfolios, PORTFOLIOS_CACHE_TTL)
      .then((items) => {
        if (!mountedRef.current) return;
        setPortfolios(items);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!mountedRef.current) return;
        setLoading(false);
        setError(getRequestErrorMessage(err, 'Error al cargar carteras'));
      });
  }

  async function handleCreate() {
    const name = newName.trim();
    if (saving || !name || name.length < 2) return;
    setSaving(true);
    setError('');
    try {
      const created = await createPortfolio({ name, color: newColor });
      invalidateAfterPortfolioMutation();
      if (!mountedRef.current) return;
      setPortfolios((prev) => [created, ...prev]);
      onSelectPortfolio(created.id, created);
      setCreating(false);
      setNewName('');
      setNewColor(PRESET_COLORS[0]);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(getRequestErrorMessage(err, 'Error al crear cartera'));
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }

  return (
    <section className="flex h-full flex-col gap-4 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-violet-100 dark:bg-violet-500/15 text-violet-600 dark:text-violet-300">
            <FolderOpen className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold text-text-primary">Cartera</h2>
            {!active && <p className="text-[11px] text-text-muted">Sin asignar</p>}
          </div>
        </div>
        <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-text-secondary transition hover:text-text-primary">
          <input
            type="checkbox"
            className="size-4 rounded border-primary-border text-primary accent-action-primary"
            checked={active}
            onChange={handleToggle}
          />
          Asignar
        </label>
      </header>

      {active && (
        <div className="space-y-3 border-t border-border-soft pt-4">
          {error && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-xl border border-state-danger/20 bg-state-danger-bg px-3 py-2 text-xs font-semibold text-state-danger"
            >
              <span>{error}</span>
              {!loading && portfolios.length === 0 && (
                <button
                  type="button"
                  className={`shrink-0 rounded-full bg-card px-3 py-2 font-semibold ${actionMotionClass}`}
                  onClick={loadPortfolios}
                >
                  Reintentar
                </button>
              )}
            </div>
          )}

          {loading && portfolios.length === 0 ? (
            <div role="status" aria-label="Cargando carteras" className="flex flex-wrap items-center gap-1.5">
              <div className="h-8 w-24 animate-pulse rounded-full bg-surface-subtle" />
              <div className="h-8 w-28 animate-pulse rounded-full bg-surface-subtle" />
            </div>
          ) : creating ? (
            <div className="grid grid-cols-2 gap-3">
              <input
                ref={inputRef}
                aria-label="Nombre de la nueva cartera"
                className="col-span-2 h-11 w-full min-w-0 rounded-xl border border-transparent bg-surface-subtle px-3.5 text-sm text-text-primary outline-none transition focus:border-primary focus:ring-2 focus:ring-primary-soft"
                placeholder="Ej. Cartera Personal"
                value={newName}
                disabled={saving}
                onChange={(event) => setNewName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    event.stopPropagation();
                    void handleCreate();
                  }
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    setCreating(false);
                    setError('');
                  }
                }}
              />
              <div className="col-span-2 flex flex-wrap items-center gap-1">
                {PRESET_COLORS.map((color, index) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Color ${index + 1}`}
                    aria-pressed={newColor === color}
                    disabled={saving}
                    className={`size-8 rounded-full border-2 transition disabled:opacity-50 ${
                      newColor === color
                        ? 'scale-110 border-primary ring-2 ring-primary-soft'
                        : 'border-transparent hover:scale-105'
                    }`}
                    style={{ backgroundColor: color }}
                    onClick={() => setNewColor(color)}
                  />
                ))}
              </div>
              <button
                type="button"
                className={`inline-flex h-10 items-center gap-1 rounded-full border border-border-soft bg-card px-4 text-xs font-semibold text-text-secondary hover:bg-surface-subtle ${actionMotionClass}`}
                disabled={saving}
                onClick={() => {
                  setCreating(false);
                  setError('');
                }}
              >
                <X className="size-3.5" aria-hidden="true" />
                Cancelar
              </button>
              <button
                type="button"
                className={`inline-flex h-10 items-center gap-1 rounded-full bg-action-primary px-4 text-xs font-semibold text-action-foreground hover:bg-action-primary-hover disabled:opacity-50 ${actionMotionClass}`}
                disabled={newName.trim().length < 2 || saving}
                onClick={() => void handleCreate()}
              >
                <Check className="size-3.5" aria-hidden="true" />
                {saving ? 'Creando...' : 'Crear'}
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {portfolios.map((p) => {
                const selected = selectedPortfolioId === p.id;
                const noLateFee = Boolean(p.noLateFee) || isNoLateFeePortfolio(p);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={selected}
                    className={`inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold ${actionMotionClass} ${
                      selected
                        ? 'border-transparent bg-action-primary text-action-foreground shadow-soft'
                        : 'border-border-soft bg-surface-subtle text-text-primary hover:border-primary/40'
                    }`}
                    onClick={() => onSelectPortfolio(p.id, p)}
                  >
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: p.color }}
                    />
                    <span className="min-w-0 break-words">{p.name}</span>
                    {noLateFee && (
                      <span className={`text-[10px] font-bold ${selected ? 'text-action-foreground' : 'text-violet-700 dark:text-violet-300'}`}>Sin mora</span>
                    )}
                  </button>
                );
              })}
              {!error && portfolios.length === 0 && (
                <span className="text-xs font-medium text-text-muted">No hay carteras creadas</span>
              )}
              <button
                type="button"
                aria-label="Nueva cartera"
                className={`inline-flex min-h-10 items-center gap-1 rounded-full bg-violet-100 px-3.5 py-2 text-xs font-semibold text-violet-700 dark:bg-violet-500/15 dark:text-violet-300 ${actionMotionClass}`}
                onClick={() => {
                  setCreating(true);
                  setError('');
                }}
              >
                <Plus className="size-3.5" aria-hidden="true" />
                Nueva
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
