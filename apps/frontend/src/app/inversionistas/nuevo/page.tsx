'use client';

import { useState, useRef, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  TrendingUp,
  CalendarDays,
  Camera,
  Save,
  UserPlus,
  X,
  Wallet,
  Percent,
  Banknote,
} from 'lucide-react';
import { createInvestor, getInvestor, updateInvestor } from '@/lib/api/investors';
import { createInvestment } from '@/lib/api/investments';
import { compressImage } from '@/lib/compress-image';
import { invalidateCache } from '@/lib/use-client-cache';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { getNextMonthIsoDate } from '@/components/ui/date-picker.helpers';
import {
  calculateMonthlyInterest,
  formatDopCurrency,
} from '@/components/investors/investor-calculation.helpers';
import {
  getApiErrorMessage,
  getInvestorNameValidationError,
} from '@/components/investors/investor-form.helpers';
import { InvestmentReceiptModal } from '@/components/investors/investment-receipt-modal';
import type { InvestorInvestmentSummary, InvestorItem } from '@inversiones/shared';

function maskCedula(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 10) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 10)}-${digits.slice(10)}`;
}

function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 10);
  if (digits.length <= 3) return digits ? `(${digits}` : '';
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

function cleanCedula(value: string): string {
  return value.replace(/\D/g, '');
}

function cleanPhone(value: string): string {
  return value.replace(/\D/g, '');
}

function formatIntegerAmount(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function parseIntegerAmount(value: string): number {
  return Number(value.replace(/,/g, '')) || 0;
}

function toDateInputValue(value?: string): string {
  if (!value) return '';
  return value.slice(0, 10);
}

const termOptions = [
  { value: '6m', label: '6 meses' },
  { value: '12m', label: '12 meses' },
  { value: '18m', label: '18 meses' },
  { value: '24m', label: '24 meses' },
  { value: 'indefinido', label: 'Indefinido' },
] as const;

const termMonths: Record<string, number | null> = {
  '6m': 6,
  '12m': 12,
  '18m': 18,
  '24m': 24,
  indefinido: null,
};

const inputClass =
  'h-12 w-full rounded-xl border border-border-strong-ui bg-card px-4 text-sm font-medium text-text-primary outline-none transition focus:border-primary focus:ring-2 focus:ring-primary-soft';

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <label
        htmlFor={htmlFor}
        className="block text-[11.5px] font-semibold uppercase tracking-[0.08em] text-text-secondary"
      >
        {label}
      </label>
      {children}
    </div>
  );
}

function CardSection({
  icon,
  title,
  description,
  children,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="rounded-[20px] border border-border-soft bg-card p-5 shadow-card sm:p-6">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            {icon}
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text-primary">
              {title}
            </h2>
            <p className="mt-0.5 text-xs font-medium text-text-muted">{description}</p>
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function ProfilePhotoInput({
  photo,
  onPhotoChange,
}: {
  photo: string | null;
  onPhotoChange: (url: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const compressed = await compressImage(file, 800, 0.7);
    const reader = new FileReader();
    reader.onload = () => onPhotoChange(String(reader.result));
    reader.readAsDataURL(compressed);
  };

  return (
    <div className="shrink-0 text-center">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="group relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border-2 border-border-strong-ui bg-primary-soft text-primary transition hover:border-primary"
        aria-label={photo ? 'Cambiar foto de perfil' : 'Subir foto de perfil'}
      >
        {photo ? (
          <div
            aria-label="Foto de perfil"
            className="h-full w-full bg-cover bg-center"
            role="img"
            style={{ backgroundImage: `url(${photo})` }}
          />
        ) : (
          <Camera className="h-6 w-6" aria-hidden="true" />
        )}
        <span className="absolute inset-x-0 bottom-0 bg-text-primary/72 py-1 text-[10px] font-bold text-text-inverse opacity-0 transition group-hover:opacity-100">
          {photo ? 'Cambiar' : 'Subir'}
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
      {photo && (
        <button
          type="button"
          onClick={() => onPhotoChange(null)}
          className="mt-2 text-xs font-semibold text-state-danger hover:opacity-80"
        >
          Quitar foto
        </button>
      )}
    </div>
  );
}

function AddInvestorForm() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generateReceipt, setGenerateReceipt] = useState(true);
  const [loadedInvestor, setLoadedInvestor] = useState<InvestorItem | null>(null);
  const [createdReceipt, setCreatedReceipt] = useState<{
    investor: InvestorItem;
    investment: InvestorInvestmentSummary;
    continueAdding: boolean;
  } | null>(null);

  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    cedula: '',
    birthDate: '',
    nationality: '',
    type: 'individual',
    phone: '',
    phone2: '',
    email: '',
    capital: '',
    rate: '',
    startDate: getNextMonthIsoDate(),
    term: '12m',
    bank: '',
    notes: '',
  });

  const set = (field: string, value: string) => setForm((f) => ({ ...f, [field]: value }));

  const searchParams = useSearchParams();
  const editInvestorId = searchParams.get('investorId');
  const sourceInvestorId = searchParams.get('sourceInvestorId');
  const investorToLoadId = editInvestorId ?? sourceInvestorId;
  const isEditing = Boolean(editInvestorId);
  const isCreatingAdditionalInvestment = Boolean(sourceInvestorId) && !isEditing;

  useEffect(() => {
    if (!investorToLoadId) return;
    getInvestor(investorToLoadId)
      .then((inv) => {
        if (!inv) return;
        setLoadedInvestor(inv);
        const [firstName = '', ...rest] = inv.name.split(' ');
        setForm((f) => ({
          ...f,
          firstName,
          lastName: rest.join(' ') || '',
          cedula: inv.cedula || '',
          phone: inv.phone || '',
          phone2: inv.phone2 || '',
          email: inv.email || '',
          nationality: inv.nationality || '',
          type: inv.type || 'individual',
          birthDate: toDateInputValue(inv.birthDate),
          capital: formatIntegerAmount(String(inv.capital ?? '')),
          rate: String(inv.rate ?? ''),
          startDate: toDateInputValue(inv.startDate) || getNextMonthIsoDate(),
          term: inv.term || '12m',
          bank: inv.bank || '',
          notes: inv.notes || '',
        }));
        setPhoto(inv.photo || null);
      })
      .catch(() => {});
  }, [investorToLoadId]);

  const handleSave = async (andNew: boolean) => {
    const name = `${form.firstName.trim()} ${form.lastName.trim()}`.trim();
    const validationError = getInvestorNameValidationError(form.firstName, form.lastName);

    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);
    setError(null);
    const capital = parseIntegerAmount(form.capital);
    const calculatedMonthlyInterest = calculateMonthlyInterest(capital, Number(form.rate));
    try {
      const payload = {
        name,
        email: form.email || undefined,
        phone: cleanPhone(form.phone) || undefined,
        phone2: cleanPhone(form.phone2) || undefined,
        cedula: cleanCedula(form.cedula) || undefined,
        birthDate: form.birthDate || undefined,
        nationality: form.nationality || undefined,
        type: form.type,
        photo: photo || undefined,
        capital,
        monthlyPayment: calculatedMonthlyInterest ?? 0,
        rate: Number(form.rate) || 0,
        startDate: form.startDate || undefined,
        term: form.term,
        bank: form.bank || undefined,
        notes: form.notes || undefined,
      };

      let receiptData: typeof createdReceipt = null;
      if (isCreatingAdditionalInvestment && sourceInvestorId) {
        const investment = await createInvestment(sourceInvestorId, {
          capital,
          monthlyPayment: calculatedMonthlyInterest ?? 0,
          rate: Number(form.rate) || 0,
          startDate: form.startDate || undefined,
          term: form.term,
          notes: form.notes || undefined,
        });
        if (generateReceipt && loadedInvestor) {
          receiptData = { investor: loadedInvestor, investment, continueAdding: andNew };
        }
      } else if (isEditing && editInvestorId) {
        const profilePayload: Record<string, unknown> = {
          name,
          email: form.email || undefined,
          phone: cleanPhone(form.phone) || undefined,
          phone2: cleanPhone(form.phone2) || undefined,
          cedula: cleanCedula(form.cedula) || undefined,
          birthDate: form.birthDate || undefined,
          nationality: form.nationality || undefined,
          type: form.type,
          photo: photo || undefined,
          bank: form.bank || undefined,
          notes: form.notes || undefined,
        };
        const singleInvestment =
          loadedInvestor?.investments?.length === 1 ? loadedInvestor.investments[0] : null;
        if (singleInvestment) {
          const origCapital = Number(singleInvestment.capital);
          const origRate = Number(singleInvestment.rate);
          const origStart = toDateInputValue(singleInvestment.startDate);
          const origTerm = singleInvestment.term || '12m';
          if (capital !== origCapital) profilePayload.capital = capital;
          if ((Number(form.rate) || 0) !== origRate) profilePayload.rate = Number(form.rate) || 0;
          if (form.startDate && form.startDate !== origStart) {
            profilePayload.startDate = form.startDate;
          }
          if (form.term !== origTerm) profilePayload.term = form.term;
          if (profilePayload.capital !== undefined || profilePayload.rate !== undefined) {
            profilePayload.monthlyPayment = calculatedMonthlyInterest ?? 0;
          }
        }
        await updateInvestor(editInvestorId, profilePayload);
      } else {
        const investor = await createInvestor(payload);
        const investment = investor.investments?.[0];
        if (generateReceipt && investment) {
          receiptData = { investor, investment, continueAdding: andNew };
        }
      }
      invalidateCache('investors');
      if (andNew) {
        setForm({
          firstName: '',
          lastName: '',
          cedula: '',
          birthDate: '',
          nationality: '',
          type: 'individual',
          phone: '',
          phone2: '',
          email: '',
          capital: '',
          rate: '',
          startDate: getNextMonthIsoDate(),
          term: '12m',
          bank: '',
          notes: '',
        });
        setPhoto(null);
      } else if (!receiptData) {
        router.push(
          isCreatingAdditionalInvestment && sourceInvestorId
            ? `/inversionistas/${sourceInvestorId}`
            : '/inversionistas',
        );
      }
      if (receiptData) setCreatedReceipt(receiptData);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Error al guardar el inversionista'));
    }
    setSaving(false);
  };

  const liveCapital = parseIntegerAmount(form.capital);
  const liveRate = Number(form.rate);
  const liveMonthly = calculateMonthlyInterest(liveCapital, liveRate);
  const annualProjection = liveMonthly === null ? null : liveMonthly * 12;
  const monthsInTerm = termMonths[form.term] ?? null;
  const termProjection =
    liveMonthly === null || monthsInTerm === null ? null : liveMonthly * monthsInTerm;

  const title = isEditing
    ? 'Editar inversionista'
    : isCreatingAdditionalInvestment
      ? 'Nueva inversión'
      : 'Agregar inversionista';
  const subtitle = isEditing
    ? 'Actualiza los datos del inversionista y sus condiciones de inversión.'
    : isCreatingAdditionalInvestment
      ? 'Define el capital, la tasa y la vigencia de la nueva inversión.'
      : 'Completa la información del inversionista y su inversión inicial.';

  return (
    <div className="min-h-screen w-full bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6">
      <div className="w-full">
        <Link
          href="/inversionistas"
          className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-primary transition hover:text-primary-hover"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a inversionistas
        </Link>

        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold leading-tight tracking-[-0.02em] text-text-primary">
              {title}
            </h1>
            <p className="mt-1.5 max-w-[720px] text-sm font-medium text-text-secondary">
              {subtitle}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => router.push('/inversionistas')}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-strong-ui bg-card px-4 text-sm font-semibold text-text-secondary hover:bg-surface-subtle"
            >
              <X className="h-4 w-4" />
              Cancelar
            </button>
            {!isEditing && (
              <button
                onClick={() => handleSave(true)}
                disabled={saving}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-soft bg-primary-soft px-4 text-sm font-semibold text-primary hover:bg-surface-muted-ui disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4" />
                Guardar y nuevo
              </button>
            )}
            <button
              onClick={() => handleSave(false)}
              disabled={saving}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-text-primary px-4 text-sm font-semibold text-text-inverse hover:opacity-90 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Guardando...' : isEditing ? 'Actualizar inversionista' : 'Guardar inversión'}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-2xl border border-state-danger/30 bg-state-danger-bg px-5 py-3 text-sm font-medium text-state-danger"
          >
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
          <div className="space-y-4 xl:col-span-8">
            <CardSection
              icon={<UserPlus className="h-5 w-5" aria-hidden="true" />}
              title="Datos personales"
              description="Identificación y contacto del inversionista."
              action={<ProfilePhotoInput photo={photo} onPhotoChange={setPhoto} />}
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field label="Nombres" htmlFor="inv-first">
                  <input
                    id="inv-first"
                    value={form.firstName}
                    onChange={(e) => set('firstName', e.target.value)}
                    placeholder="Juan Carlos"
                    className={inputClass}
                  />
                </Field>
                <Field label="Apellidos" htmlFor="inv-last">
                  <input
                    id="inv-last"
                    value={form.lastName}
                    onChange={(e) => set('lastName', e.target.value)}
                    placeholder="Pérez Montero"
                    className={inputClass}
                  />
                </Field>
                <Field label="Cédula / Documento" htmlFor="inv-cedula">
                  <input
                    id="inv-cedula"
                    value={form.cedula}
                    onChange={(e) => set('cedula', maskCedula(e.target.value))}
                    placeholder="000-0000000-0"
                    className={inputClass}
                    maxLength={13}
                  />
                </Field>
                <Field label="Fecha de nacimiento" htmlFor="inv-dob">
                  <input
                    id="inv-dob"
                    type="date"
                    value={form.birthDate}
                    onChange={(e) => set('birthDate', e.target.value)}
                    className={inputClass}
                  />
                </Field>
                <Field label="Nacionalidad" htmlFor="inv-nat">
                  <input
                    id="inv-nat"
                    value={form.nationality}
                    onChange={(e) => set('nationality', e.target.value)}
                    placeholder="Dominicana"
                    className={inputClass}
                  />
                </Field>
                <Field label="Tipo de inversionista" htmlFor="inv-type">
                  <select
                    id="inv-type"
                    value={form.type}
                    onChange={(e) => set('type', e.target.value)}
                    className={inputClass}
                  >
                    <option value="individual">Individual</option>
                    <option value="empresa">Empresa</option>
                    <option value="familiar">Familiar</option>
                    <option value="institucional">Institucional</option>
                  </select>
                </Field>
                <Field label="Teléfono móvil" htmlFor="inv-phone">
                  <input
                    id="inv-phone"
                    value={form.phone}
                    onChange={(e) => set('phone', maskPhone(e.target.value))}
                    placeholder="(000) 000-0000"
                    className={inputClass}
                    maxLength={15}
                  />
                </Field>
                <Field label="Teléfono alternativo" htmlFor="inv-phone2">
                  <input
                    id="inv-phone2"
                    value={form.phone2}
                    onChange={(e) => set('phone2', maskPhone(e.target.value))}
                    placeholder="(000) 000-0000"
                    className={inputClass}
                    maxLength={15}
                  />
                </Field>
                <div className="md:col-span-2">
                  <Field label="Correo electrónico" htmlFor="inv-email">
                    <input
                      id="inv-email"
                      type="email"
                      value={form.email}
                      onChange={(e) => set('email', e.target.value)}
                      placeholder="inversionista@correo.com"
                      className={inputClass}
                    />
                  </Field>
                </div>
                <div className="md:col-span-2">
                  <Field label="Banco" htmlFor="inv-bank">
                    <input
                      id="inv-bank"
                      value={form.bank}
                      onChange={(e) => set('bank', e.target.value)}
                      placeholder="Banco de la inversión"
                      className={inputClass}
                    />
                  </Field>
                </div>
              </div>
            </CardSection>

            <CardSection
              icon={<TrendingUp className="h-5 w-5" aria-hidden="true" />}
              title="Inversión inicial y tasa"
              description="Capital, rendimiento y vigencia."
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field label="Capital inicial (RD$)" htmlFor="inv-capital">
                  <input
                    id="inv-capital"
                    inputMode="numeric"
                    value={formatIntegerAmount(form.capital)}
                    onChange={(e) => set('capital', e.target.value.replace(/\D/g, ''))}
                    placeholder="500,000"
                    className={inputClass}
                  />
                </Field>
                <Field label="Tasa de retorno (%)" htmlFor="inv-rate">
                  <input
                    id="inv-rate"
                    type="number"
                    value={form.rate}
                    onChange={(e) => set('rate', e.target.value)}
                    placeholder="12"
                    className={inputClass}
                  />
                </Field>
                <Field label="Plazo de la inversión" htmlFor="inv-term">
                  <select
                    id="inv-term"
                    value={form.term}
                    onChange={(e) => set('term', e.target.value)}
                    className={inputClass}
                  >
                    {termOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Fecha de inicio" htmlFor="inv-start">
                  <DatePickerInput
                    id="inv-start"
                    value={form.startDate}
                    onChange={(value) => set('startDate', value)}
                    className={inputClass}
                  />
                </Field>
                <div className="md:col-span-2">
                  <Field label="Notas y observaciones" htmlFor="inv-notes">
                    <textarea
                      id="inv-notes"
                      rows={3}
                      value={form.notes}
                      onChange={(e) => set('notes', e.target.value)}
                      placeholder="Condiciones especiales, acuerdos verbales, historial previo..."
                      className="w-full resize-none rounded-xl border border-border-strong-ui bg-card p-3.5 text-sm font-medium text-text-primary outline-none focus:border-primary focus:ring-2 focus:ring-primary-soft"
                    />
                  </Field>
                </div>
              </div>
            </CardSection>
          </div>

          <div className="space-y-4 xl:col-span-4 xl:sticky xl:top-[84px]">
            <section className="iwm-cash-card-gradient overflow-hidden rounded-[20px] p-5 text-white shadow-card sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/80">
                    Proyección de la inversión
                  </p>
                  <p className="mt-1 text-[15px] font-semibold tracking-[-0.01em]">
                    Interés mensual estimado
                  </p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20">
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>

              <p className="mt-3 text-[32px] font-bold leading-none tracking-[-0.03em] tabular-nums">
                {liveMonthly === null ? 'RD$0.00' : formatDopCurrency(liveMonthly)}
              </p>
              <p className="mt-1 text-xs font-medium text-white/85 tabular-nums">
                {liveCapital > 0 ? formatDopCurrency(liveCapital) : 'RD$0.00'} al{' '}
                {liveRate > 0 ? liveRate : 0}% mensual
              </p>

              <div className="mt-4 space-y-2.5">
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/15 px-3.5 py-2.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/85">
                    <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                    Proyección anual
                  </span>
                  <span className="text-sm font-bold tabular-nums">
                    {annualProjection === null ? '—' : formatDopCurrency(annualProjection)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/15 px-3.5 py-2.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/85">
                    <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                    Total al plazo
                  </span>
                  <span className="text-sm font-bold tabular-nums">
                    {termProjection === null ? '—' : formatDopCurrency(termProjection)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/15 px-3.5 py-2.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/85">
                    <Percent className="h-3.5 w-3.5" aria-hidden="true" />
                    Plazo
                  </span>
                  <span className="text-sm font-bold">
                    {termOptions.find((option) => option.value === form.term)?.label ?? '12 meses'}
                  </span>
                </div>
              </div>
            </section>

            <section className="rounded-[20px] border border-border-soft bg-card p-5 shadow-card">
              <div className="flex items-center gap-2">
                <Banknote className="h-4 w-4 text-primary" aria-hidden="true" />
                <p className="text-sm font-semibold text-text-primary">Resumen del capital</p>
              </div>
              <dl className="mt-3 space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-text-muted">Capital inicial</dt>
                  <dd className="font-semibold text-text-primary tabular-nums">
                    {formatDopCurrency(liveCapital)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-text-muted">Rendimiento mensual</dt>
                  <dd className="font-semibold text-primary tabular-nums">
                    {liveMonthly === null ? '—' : formatDopCurrency(liveMonthly)}
                  </dd>
                </div>
              </dl>

              {!isEditing && (
                <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-border-soft bg-surface-subtle px-4 py-3">
                  <input
                    checked={generateReceipt}
                    className="h-4 w-4 accent-primary"
                    onChange={(event) => setGenerateReceipt(event.target.checked)}
                    type="checkbox"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-text-primary">
                      Generar recibo
                    </span>
                    <span className="block text-xs font-medium text-text-muted">
                      Abrir el recibo de recepción de capital al guardar.
                    </span>
                  </span>
                </label>
              )}

              <button
                onClick={() => handleSave(false)}
                disabled={saving}
                className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-text-primary px-4 text-sm font-semibold text-text-inverse hover:opacity-90 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving
                  ? 'Guardando...'
                  : isEditing
                    ? 'Actualizar inversionista'
                    : 'Guardar inversión'}
              </button>
            </section>
          </div>
        </div>
      </div>

      {createdReceipt && (
        <InvestmentReceiptModal
          investment={createdReceipt.investment}
          investor={createdReceipt.investor}
          onClose={() => {
            const receipt = createdReceipt;
            setCreatedReceipt(null);
            if (!receipt.continueAdding) router.push(`/inversionistas/${receipt.investor.id}`);
          }}
        />
      )}
    </div>
  );
}

export default function AddInvestorPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-page">
          <p className="text-sm font-medium text-text-subtle">Cargando...</p>
        </div>
      }
    >
      <AddInvestorForm />
    </Suspense>
  );
}
