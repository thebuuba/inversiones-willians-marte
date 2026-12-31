'use client';

export interface CountInCashToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  direction: 'in' | 'out';
}

export function CountInCashToggle({
  checked,
  onChange,
  disabled = false,
  direction,
}: CountInCashToggleProps) {
  const activeLabel = direction === 'in' ? 'Suma en caja' : 'Resta de caja';

  return (
    <label
      className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition ${
        checked
          ? 'border-border-soft bg-surface-subtle/60 hover:border-primary/40'
          : 'border-state-warning/40 bg-state-warning-bg/70'
      }`}
    >
      <span className="flex min-w-0 items-center gap-3">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          disabled={disabled}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className={`relative flex h-5 w-10 shrink-0 items-center rounded-full transition peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary ${
            checked ? 'bg-action-primary' : 'bg-border-strong-ui'
          }`}
        >
          <span
            className={`absolute left-0.5 top-0.5 size-4 rounded-full bg-card shadow-sm transition ${
              checked ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </span>
        <span className="truncate text-[13px] font-semibold text-text-primary">
          Contar en caja
        </span>
      </span>
      <span
        className={
          checked
            ? 'shrink-0 rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary'
            : 'shrink-0 rounded-full bg-card px-2.5 py-0.5 text-xs font-semibold text-state-warning'
        }
      >
        {checked ? activeLabel : 'No cuenta en caja'}
      </span>
    </label>
  );
}
