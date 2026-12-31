'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { ClientDetail } from '@inversiones/shared';
import { PAYROLL_DAY_OPTIONS } from '@/components/payroll/payroll.helpers';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { PolymetField, polymetInputClass } from '@/components/ui/polymet-form-primitives';
import { updateClient } from '@/lib/api/clients';
import {
  invalidateAfterClientMutation,
  invalidateAfterPayrollMutation,
} from '@/lib/cache-invalidation';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { getClientFormFromClient, getClientPayload, type ClientFormState } from './client-form';
import {
  AlertTriangle,
  Ban,
  ExternalLink,
  Loader2,
  Save,
  X,
} from 'lucide-react';

const PROVINCE_OPTIONS = [
  '',
  'Distrito Nacional',
  'Santo Domingo',
  'Santiago',
  'La Vega',
  'San Cristóbal',
  'Puerto Plata',
  'Duarte',
  'La Altagracia',
  'San Pedro de Macorís',
  'La Romana',
  'Espaillat',
  'Monseñor Nouel',
  'Samaná',
  'María Trinidad Sánchez',
  'Sánchez Ramírez',
  'Valverde',
  'Monte Cristi',
  'Dajabón',
  'Santiago Rodríguez',
  'San José de Ocoa',
  'Azua',
  'Peravia',
  'Barahona',
  'Baoruco',
  'Independencia',
  'Pedernales',
  'San Juan',
  'Elías Piña',
  'El Seibo',
  'Hato Mayor',
  'Monte Plata',
  'Hermanas Mirabal',
];

const GENDER_OPTIONS = ['', 'Femenino', 'Masculino', 'Otro'];
const MARITAL_STATUS_OPTIONS = [
  '',
  'Soltero/a',
  'Casado/a',
  'Unión libre',
  'Divorciado/a',
  'Viudo/a',
];
const INCOME_TYPE_OPTIONS = ['', 'Empleado', 'Independiente', 'Negocio propio', 'Pensionado'];
const WORK_TENURE_OPTIONS = [
  '',
  'Menos de 6 meses',
  '6 meses a 1 año',
  '1 a 3 años',
  '3 a 5 años',
  'Más de 5 años',
];
const GUARANTOR_RELATION_OPTIONS = ['', 'Familiar', 'Amigo/a', 'Cónyuge', 'Otro'];

function maskCedula(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 10) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 10)}-${digits.slice(10)}`;
}

function formatLocalPhone(digits: string): string {
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (value.startsWith('+1')) {
    const local = digits.startsWith('1') ? digits.slice(1) : digits;
    const formatted = formatLocalPhone(local.slice(0, 10));
    return formatted ? `+1 ${formatted}` : '+1';
  }
  return formatLocalPhone(digits.slice(0, 10));
}

function extractErrorMessage(err: unknown): string {
  let message = 'No se pudo actualizar el perfil. Inténtalo de nuevo.';
  if (err && typeof err === 'object') {
    const responseData = (err as { response?: { data?: Record<string, unknown> } }).response?.data;
    if (responseData) {
      if (Array.isArray(responseData.message)) message = responseData.message.join(' ');
      else if (responseData.message) message = String(responseData.message);
      else if (responseData.error) message = String(responseData.error);
    } else if ('request' in err && (err as { request?: unknown }).request) {
      message = 'No se pudo conectar con el servidor. Verifica tu conexión e inténtalo de nuevo.';
    }
  }
  return message;
}

function SectionHeading({
  title,
  tone,
}: {
  title: string;
  tone: 'teal' | 'sky' | 'violet' | 'amber' | 'rose';
}) {
  const toneClass =
    tone === 'sky'
      ? 'bg-sky-500'
      : tone === 'violet'
        ? 'bg-violet-500'
        : tone === 'amber'
          ? 'bg-amber-500'
          : tone === 'rose'
            ? 'bg-state-danger'
            : 'bg-action-primary';

  return (
    <div className="mb-4 flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className={cn('h-5 w-1.5 shrink-0 rounded-full', toneClass)}
      />
      <h3 className="text-base font-bold tracking-tight text-text-primary">{title}</h3>
    </div>
  );
}

export function ClientProfileEditPanel({
  client,
  onCancel,
  onSaved,
}: {
  client: ClientDetail;
  onCancel: () => void;
  onSaved: (updated: ClientDetail) => void;
}) {
  const [form, setForm] = useState<ClientFormState>(() => getClientFormFromClient(client));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    formRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    formRef.current?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
  }, []);
  const idPrefix = useId();
  const fieldId = (name: string) => `${idPrefix}-${name}`;

  const cityOptions =
    form.city && !PROVINCE_OPTIONS.includes(form.city)
      ? [PROVINCE_OPTIONS[0], form.city, ...PROVINCE_OPTIONS.slice(1)]
      : PROVINCE_OPTIONS;

  function updateField<K extends keyof ClientFormState>(field: K, value: ClientFormState[K]) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const firstName = form.firstName.trim();
    const lastName = form.lastName.trim();
    if (firstName.length < 2 || lastName.length < 2) {
      setError('Completa nombre y apellido con al menos 2 caracteres.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const payload = getClientPayload(form, true);
      const updated = await updateClient(client.id, payload);
      invalidateAfterClientMutation(client.id);
      if ((form.payrollDay ?? '') !== (client.payrollDay ?? '')) {
        invalidateAfterPayrollMutation();
      }
      toast.success('Perfil actualizado.');
      onSaved({
        ...client,
        ...updated,
        loans: client.loans,
        cards: client.cards,
      });
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const isBlacklisted = Boolean(form.blacklisted);

  return (
    <form ref={formRef} onSubmit={(event) => void handleSubmit(event)} noValidate className="flex flex-1 scroll-mt-24 flex-col gap-4">
      {error ? (
        <div
          role="alert"
          className="mx-5 mt-5 flex items-start gap-2.5 rounded-2xl border border-state-danger/25 bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger sm:mx-6"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{error}</span>
          <button
            type="button"
            aria-label="Cerrar error"
            onClick={() => setError('')}
            className="text-state-danger transition hover:opacity-75"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <section aria-label="Datos personales" className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <SectionHeading title="Datos personales" tone="violet" />
          <div className="grid grid-cols-1 gap-3.5">
            <PolymetField label="Nombres" htmlFor={fieldId('firstName')} required>
              <input
                id={fieldId('firstName')}
                type="text"
                required
                className={cn(polymetInputClass, 'h-9')}
                placeholder="María Isabel"
                value={form.firstName}
                onChange={(e) => updateField('firstName', e.target.value)}
              />
            </PolymetField>

            <PolymetField label="Apellidos" htmlFor={fieldId('lastName')} required>
              <input
                id={fieldId('lastName')}
                type="text"
                required
                className={cn(polymetInputClass, 'h-9')}
                placeholder="González Pérez"
                value={form.lastName}
                onChange={(e) => updateField('lastName', e.target.value)}
              />
            </PolymetField>

            <PolymetField label="Cédula" htmlFor={fieldId('identification')}>
              <input
                id={fieldId('identification')}
                type="text"
                className={cn(polymetInputClass, 'h-9 tabular-nums')}
                placeholder="001-1234567-3"
                value={form.identification}
                onChange={(e) => updateField('identification', e.target.value.slice(0, 32))}
              />
            </PolymetField>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={fieldId('birthDate')}
                  className="block text-xs font-semibold text-text-secondary"
                >
                  Fecha de nacimiento
                </label>
                {form.birthDate ? (
                  <button
                    type="button"
                    onClick={() => updateField('birthDate', '')}
                    className="text-xs font-semibold text-text-muted transition hover:text-state-danger"
                  >
                    Limpiar
                  </button>
                ) : null}
              </div>
              <DatePickerInput
                id={fieldId('birthDate')}
                value={form.birthDate}
                onChange={(next) => updateField('birthDate', next)}
                placeholder="Seleccionar fecha"
                className={cn(polymetInputClass, 'h-9 tabular-nums')}
              />
            </div>

            <PolymetField label="Estado civil" htmlFor={fieldId('maritalStatus')}>
              <select
                id={fieldId('maritalStatus')}
                className={cn(polymetInputClass, 'h-9')}
                value={form.maritalStatus}
                onChange={(e) => updateField('maritalStatus', e.target.value)}
              >
                {MARITAL_STATUS_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option || 'Seleccionar'}
                  </option>
                ))}
              </select>
            </PolymetField>

          </div>
        </section>
        <section aria-label="Contacto" className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <SectionHeading title="Contacto" tone="sky" />
          <div className="grid grid-cols-1 gap-3.5">
            <PolymetField label="Teléfono" htmlFor={fieldId('phone')}>
              <input
                id={fieldId('phone')}
                type="tel"
                className={cn(polymetInputClass, 'h-9 tabular-nums')}
                placeholder="(809) 555-0142"
                value={form.phone}
                onChange={(e) => updateField('phone', maskPhone(e.target.value))}
              />
            </PolymetField>

            <PolymetField label="Correo" htmlFor={fieldId('email')}>
              <input
                id={fieldId('email')}
                type="email"
                className={cn(polymetInputClass, 'h-9')}
                placeholder="cliente@correo.com"
                value={form.email}
                onChange={(e) => updateField('email', e.target.value)}
              />
            </PolymetField>

            <PolymetField label="Dirección" htmlFor={fieldId('address')} >
              <input
                id={fieldId('address')}
                type="text"
                className={cn(polymetInputClass, 'h-9')}
                placeholder="Calle, número, sector"
                value={form.address}
                onChange={(e) => updateField('address', e.target.value)}
              />
            </PolymetField>

          </div>
        </section>

        <section aria-label="Trabajo e ingresos" className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <SectionHeading title="Trabajo e ingresos" tone="amber" />
          <div className="grid grid-cols-1 gap-3.5">

            <PolymetField label="Ocupación" htmlFor={fieldId('occupation')}>
              <input
                id={fieldId('occupation')}
                type="text"
                className={cn(polymetInputClass, 'h-9')}
                placeholder="Ej. Comerciante"
                value={form.occupation ?? ''}
                onChange={(e) => updateField('occupation', e.target.value)}
              />
            </PolymetField>

            <PolymetField label="Negocio o empresa" htmlFor={fieldId('workplace')}>
              <input
                id={fieldId('workplace')}
                type="text"
                className={cn(polymetInputClass, 'h-9')}
                placeholder="Ej. Colmado La Esquina"
                value={form.workplace ?? ''}
                onChange={(e) => updateField('workplace', e.target.value)}
              />
            </PolymetField>

            <PolymetField label="Ingreso mensual RD$" htmlFor={fieldId('monthlyIncome')}>
              <input
                id={fieldId('monthlyIncome')}
                type="number"
                min="0"
                step="100"
                inputMode="decimal"
                className={cn(polymetInputClass, 'h-9 tabular-nums')}
                placeholder="0"
                value={form.monthlyIncome ?? ''}
                onChange={(e) => updateField('monthlyIncome', e.target.value)}
              />
            </PolymetField>

          </div>
        </section>

        <section aria-label="Garante y referencia" className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 lg:col-span-3">
          <SectionHeading

            title="Garante y referencia"
            tone="amber"
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <PolymetField label="Garante" htmlFor={fieldId('guarantorName')}>
              <input
                id={fieldId('guarantorName')}
                type="text"
                className={cn(polymetInputClass, 'h-9')}
                placeholder="Nombre completo"
                value={form.guarantorName ?? ''}
                onChange={(e) => updateField('guarantorName', e.target.value)}
              />
            </PolymetField>

            <PolymetField label="Relación" htmlFor={fieldId('guarantorRelation')}>
              <select
                id={fieldId('guarantorRelation')}
                className={cn(polymetInputClass, 'h-9')}
                value={form.guarantorRelation ?? ''}
                onChange={(e) => updateField('guarantorRelation', e.target.value)}
              >
                {GUARANTOR_RELATION_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option || 'Seleccionar'}
                  </option>
                ))}
              </select>
            </PolymetField>

            <PolymetField label="Teléfono garante" htmlFor={fieldId('guarantorPhone')}>
              <input
                id={fieldId('guarantorPhone')}
                type="tel"
                className={cn(polymetInputClass, 'h-9 tabular-nums')}
                placeholder="(809) 555-0000"
                value={form.guarantorPhone ?? ''}
                onChange={(e) => updateField('guarantorPhone', maskPhone(e.target.value))}
              />
            </PolymetField>

            <PolymetField label="Cédula garante" htmlFor={fieldId('guarantorIdentification')}>
              <input
                id={fieldId('guarantorIdentification')}
                type="text"
                className={cn(polymetInputClass, 'h-9 tabular-nums')}
                placeholder="000-0000000-0"
                value={form.guarantorIdentification ?? ''}
                onChange={(e) => updateField('guarantorIdentification', maskCedula(e.target.value))}
              />
            </PolymetField>

            <PolymetField label="Referencia personal" htmlFor={fieldId('referenceName')}>
              <input
                id={fieldId('referenceName')}
                type="text"
                className={cn(polymetInputClass, 'h-9')}
                placeholder="Nombre completo"
                value={form.referenceName ?? ''}
                onChange={(e) => updateField('referenceName', e.target.value)}
              />
            </PolymetField>

            <PolymetField label="Teléfono referencia" htmlFor={fieldId('referencePhone')}>
              <input
                id={fieldId('referencePhone')}
                type="tel"
                className={cn(polymetInputClass, 'h-9 tabular-nums')}
                placeholder="(809) 555-0000"
                value={form.referencePhone ?? ''}
                onChange={(e) => updateField('referencePhone', maskPhone(e.target.value))}
              />
            </PolymetField>
          </div>
        </section>

        <section aria-label="Información adicional" className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 lg:col-span-3">
          <SectionHeading title="Información adicional" tone="teal" />
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <PolymetField label="Género" htmlFor={fieldId('gender')}>
              <select
                id={fieldId('gender')}
                className={cn(polymetInputClass, 'h-9')}
                value={form.gender}
                onChange={(e) => updateField('gender', e.target.value)}
              >
                {GENDER_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option || 'Seleccionar'}
                  </option>
                ))}
              </select>
            </PolymetField>
            <PolymetField label="Nacionalidad" htmlFor={fieldId('nationality')}>
              <input
                id={fieldId('nationality')}
                type="text"
                className={cn(polymetInputClass, 'h-9')}
                placeholder="Dominicana"
                value={form.nationality}
                onChange={(e) => updateField('nationality', e.target.value)}
              />
            </PolymetField>
            <PolymetField label="Dependientes" htmlFor={fieldId('dependents')}>
              <input
                id={fieldId('dependents')}
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                className={cn(polymetInputClass, 'h-9 tabular-nums')}
                placeholder="0"
                value={form.dependents}
                onChange={(e) => updateField('dependents', e.target.value)}
              />
            </PolymetField>
            <PolymetField label="Teléfono alterno" htmlFor={fieldId('altPhone')}>
              <input
                id={fieldId('altPhone')}
                type="tel"
                className={cn(polymetInputClass, 'h-9 tabular-nums')}
                placeholder="(809) 555-0000"
                value={form.altPhone}
                onChange={(e) => updateField('altPhone', maskPhone(e.target.value))}
              />
            </PolymetField>
            <PolymetField label="Ciudad" htmlFor={fieldId('city')}>
              <select
                id={fieldId('city')}
                className={cn(polymetInputClass, 'h-9')}
                value={form.city ?? ''}
                onChange={(e) => updateField('city', e.target.value)}
              >
                {cityOptions.map((option) => (
                  <option key={option} value={option}>
                    {option || 'Seleccionar'}
                  </option>
                ))}
              </select>
            </PolymetField>
            <PolymetField label="Tipo de ingreso" htmlFor={fieldId('incomeType')}>
              <select
                id={fieldId('incomeType')}
                className={cn(polymetInputClass, 'h-9')}
                value={form.incomeType ?? ''}
                onChange={(e) => updateField('incomeType', e.target.value)}
              >
                {INCOME_TYPE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option || 'Seleccionar'}
                  </option>
                ))}
              </select>
            </PolymetField>
            <PolymetField label="Antigüedad" htmlFor={fieldId('workTenure')}>
              <select
                id={fieldId('workTenure')}
                className={cn(polymetInputClass, 'h-9')}
                value={form.workTenure ?? ''}
                onChange={(e) => updateField('workTenure', e.target.value)}
              >
                {WORK_TENURE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option || 'Seleccionar'}
                  </option>
                ))}
              </select>
            </PolymetField>
          </div>
        </section>

        <section aria-label="Nómina y control de riesgo" className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 lg:col-span-3">
          <SectionHeading

            title="Nómina y control de riesgo"
            tone={isBlacklisted ? 'rose' : 'teal'}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <PolymetField label="Día de nómina" htmlFor={fieldId('payrollDay')}>
              <select
                id={fieldId('payrollDay')}
                className={cn(polymetInputClass, 'h-9')}
                value={form.payrollDay ?? ''}
                onChange={(e) => updateField('payrollDay', e.target.value)}
              >
                {PAYROLL_DAY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </PolymetField>

            <PolymetField label="Límite de crédito RD$" htmlFor={fieldId('creditLimit')}>
              <input
                id={fieldId('creditLimit')}
                type="number"
                min="0"
                step="100"
                inputMode="decimal"
                className={cn(polymetInputClass, 'h-9 tabular-nums')}
                placeholder="Sin tope fijo"
                value={form.creditLimit ?? ''}
                onChange={(e) => updateField('creditLimit', e.target.value)}
              />
            </PolymetField>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-text-secondary">
                Restricción de cartera
              </span>
              <label
                className={cn(
                  'flex h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 transition',
                  isBlacklisted
                    ? 'border-state-danger/35 bg-state-danger-bg text-state-danger'
                    : 'border-transparent bg-surface-subtle text-text-primary hover:bg-surface-muted-ui',
                )}
              >
                <span className="inline-flex items-center gap-2 text-sm font-semibold">
                  <Ban className="size-4 shrink-0" aria-hidden="true" />
                  Lista negra
                </span>
                <input
                  type="checkbox"
                  checked={isBlacklisted}
                  onChange={(e) => updateField('blacklisted', e.target.checked)}
                  className="size-4 rounded border-border-soft accent-state-danger"
                />
              </label>
            </div>

            {isBlacklisted ? (
              <PolymetField
                label="Motivo de lista negra"
                htmlFor={fieldId('blacklistReason')}
                className="sm:col-span-2 lg:col-span-3"
              >
                <input
                  id={fieldId('blacklistReason')}
                  type="text"
                  maxLength={240}
                  className={cn(polymetInputClass, 'h-9')}
                  placeholder="Ej. Incumplimiento reiterado o referencias no verificadas"
                  value={form.blacklistReason ?? ''}
                  onChange={(e) => updateField('blacklistReason', e.target.value)}
                />
              </PolymetField>
            ) : null}
          </div>
        </section>
      </div>

      <div className="order-first flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/clientes/${client.id}/editar`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary transition hover:text-primary"
        >
          <ExternalLink className="size-3.5" aria-hidden="true" />
          Foto y edición completa
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            aria-label="Cancelar edición"
            onClick={onCancel}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border-soft bg-card px-4 text-xs font-semibold text-text-secondary shadow-soft transition hover:bg-surface-subtle hover:text-text-primary disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-action-primary px-5 text-xs font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="size-3.5" aria-hidden="true" />
            )}
            {saving ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </div>
    </form>
  );
}
