'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import type { GlobalSearchResult, GlobalSearchRole } from '@inversiones/shared';
import { globalSearch } from '@/lib/api/search';

const roleLabels: Record<GlobalSearchRole, string> = {
  CLIENT: 'Cliente',
  LOAN: 'Préstamo',
  INVESTOR: 'Inversionista',
  BORROWER: 'Prestatario',
};

export function GlobalSearch() {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GlobalSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const normalizedQuery = query.trim();

  useEffect(() => {
    if (normalizedQuery.length < 2) return;

    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      try {
        setResults(await globalSearch(normalizedQuery, controller.signal));
      } catch {
        if (!controller.signal.aborted) setResults([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [normalizedQuery]);

  useEffect(() => {
    function closeOnOutsideClick(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function handleShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', handleShortcut);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', handleShortcut);
    };
  }, []);

  const showPanel = open && normalizedQuery.length >= 2;

  return (
    <div className="relative w-full max-w-[420px]" ref={containerRef}>
      <div className="flex h-11 items-center gap-2.5 rounded-full bg-card px-4 shadow-soft transition hover:shadow-card focus-within:ring-2 focus-within:ring-primary/25 dark:ring-1 dark:ring-white/5">
        <Search className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <input
          ref={inputRef}
          aria-autocomplete="list"
          aria-controls="global-search-results"
          aria-expanded={showPanel}
          aria-label="Buscar en todo el sistema"
          className="min-w-0 flex-1 bg-transparent text-sm font-medium text-text-primary outline-none placeholder:text-text-muted"
          onChange={(event) => {
            const nextQuery = event.target.value;
            setQuery(nextQuery);
            setOpen(true);
            if (nextQuery.trim() !== normalizedQuery) {
              setLoading(nextQuery.trim().length >= 2);
            }
            if (nextQuery.trim().length < 2) setResults([]);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setOpen(false);
          }}
          placeholder="Buscar cliente, préstamo, cédula..."
          role="combobox"
          type="search"
          value={query}
        />
        <kbd className="hidden h-5 items-center rounded-md bg-surface-subtle px-1.5 text-[11px] font-semibold text-text-muted sm:inline-flex">
          ⌘K
        </kbd>
      </div>

      {showPanel && (
        <section
          className="absolute left-0 right-0 top-13 z-50 overflow-hidden rounded-[1.5rem] border border-border-soft bg-card shadow-modal"
          id="global-search-results"
          role="listbox"
        >
          {loading ? (
            <p className="px-5 py-6 text-sm text-text-muted">Buscando...</p>
          ) : results.length === 0 ? (
            <p className="px-5 py-6 text-sm text-text-muted">No encontramos resultados.</p>
          ) : (
            <div className="max-h-[min(65vh,32rem)] overflow-y-auto p-2">
              {results.map((result) => (
                <Link
                  className="flex items-center justify-between gap-4 rounded-xl px-3 py-2.5 transition hover:bg-surface-subtle focus-visible:bg-surface-subtle focus-visible:outline-none"
                  href={result.href}
                  key={result.id}
                  onClick={() => setOpen(false)}
                  role="option"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-text-primary">
                      {result.title}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-text-muted">
                      {result.description}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-wrap justify-end gap-1">
                    {result.roles.map((role) => (
                      <span
                        className="rounded-full bg-surface-muted-ui px-2 py-0.5 text-[11px] font-semibold text-text-secondary"
                        key={role}
                      >
                        {roleLabels[role]}
                      </span>
                    ))}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
