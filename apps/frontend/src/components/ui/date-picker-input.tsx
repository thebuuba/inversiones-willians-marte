'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { buildCalendarWeeks, parseIsoDate } from './date-picker.helpers';

const weekdays = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'];

function getInitialMonth(value: string): Date {
  return parseIsoDate(value) ?? new Date();
}

function monthLabel(date: Date): string {
  return date.toLocaleDateString('es-DO', { month: 'long', year: 'numeric' });
}

interface DatePickerInputProps {
  id?: string;
  value: string;
  displayValue?: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  invalid?: boolean;
  placement?: 'top' | 'bottom';
}

export function DatePickerInput({
  id,
  value,
  displayValue,
  onChange,
  className = '',
  placeholder = 'yyyy-mm-dd',
  invalid = false,
  placement = 'bottom',
}: DatePickerInputProps) {
  const [open, setOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() => getInitialMonth(value));
  const rootRef = useRef<HTMLDivElement>(null);
  const weeks = useMemo(
    () => buildCalendarWeeks(visibleMonth.getFullYear(), visibleMonth.getMonth(), value),
    [value, visibleMonth],
  );

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function moveMonth(offset: number) {
    setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  }

  function selectDate(iso: string) {
    onChange(iso);
    setOpen(false);
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setVisibleMonth(getInitialMonth(value));
          setOpen((current) => !current);
        }}
        className={`${className} flex items-center justify-between gap-2 text-left ${invalid ? 'border-state-danger' : ''}`}
      >
        <span className={value ? '' : 'text-text-subtle'}>
          {value ? (displayValue ?? value) : placeholder}
        </span>
        <CalendarDays className="h-4 w-4 shrink-0 text-text-secondary" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Selector de fecha"
          className={`absolute left-0 z-[80] w-[244px] rounded-[20px] border border-border-soft bg-card p-3 text-text-secondary shadow-modal dark:ring-1 dark:ring-white/10 ${
            placement === 'top' ? 'bottom-[calc(100%+6px)]' : 'top-[calc(100%+6px)]'
          }`}
        >
          <div className="mb-2 grid grid-cols-[28px_1fr_28px] items-center">
            <button
              type="button"
              aria-label="Mes anterior"
              onClick={() => moveMonth(-1)}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
            >
              <ChevronLeft className="h-3.5 w-3.5" strokeWidth={2.25} />
            </button>
            <p
              aria-live="polite"
              className="text-center text-[13px] font-bold capitalize text-text-primary"
            >
              {monthLabel(visibleMonth)}
            </p>
            <button
              type="button"
              aria-label="Mes siguiente"
              onClick={() => moveMonth(1)}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
            >
              <ChevronRight className="h-3.5 w-3.5" strokeWidth={2.25} />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-y-0.5">
            {weekdays.map((day) => (
              <div
                key={day}
                className="flex h-6 items-center justify-center text-[11px] font-semibold text-text-muted"
              >
                {day}
              </div>
            ))}
            {weeks.flat().map((day) => (
              <button
                key={day.iso}
                type="button"
                aria-label={day.iso}
                aria-pressed={day.selected}
                onClick={() => selectDate(day.iso)}
                className={`mx-auto flex h-7 w-7 items-center justify-center rounded-lg text-xs font-medium tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25 ${
                  day.selected
                    ? 'bg-action-primary font-bold text-action-foreground'
                    : day.inCurrentMonth
                      ? 'text-text-primary hover:bg-primary-soft hover:text-primary'
                      : 'text-text-subtle hover:bg-surface-subtle'
                }`}
              >
                {day.date}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
