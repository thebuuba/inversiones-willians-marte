'use client';

import { useState, useRef, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Camera, Receipt, TrendingUp, UserPlus } from 'lucide-react';
import { createInvestor, getInvestor, updateInvestor } from '@/lib/api/investors';
import { createInvestment } from '@/lib/api/investments';
import { compressImage } from '@/lib/compress-image';
import { invalidateAfterInvestorMutation } from '@/lib/cache-invalidation';
import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';
import { cn } from '@/lib/utils';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { getNextMonthIsoDate } from '@/components/ui/date-picker.helpers';
import { calculateMonthlyInterest } from '@/components/investors/investor-calculation.helpers';
import {
  getApiErrorMessage,
  getInvestorNameValidationError,
} from '@/components/investors/investor-form.helpers';
import { InvestmentReceiptModal } from '@/components/investors/investment-receipt-modal';
import {
  PolymetErrorBanner,
  PolymetField,
  PolymetFormHeader,
  PolymetFormSection,
  PolymetPillGroup,
  polymetInputClass,
  polymetTextareaClass,
} from '@/components/ui/polymet-form-primitives';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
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

const investorTypeOptions = [
  { value: 'individual', label: 'Individual' },
  { value: 'empresa', label: 'Empresa' },
  { value: 'familiar', label: 'Familiar' },
  { value: 'institucional', label: 'Institucional' },
] as const;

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
        className="group relative flex size-14 items-center justify-center overflow-hidden rounded-full bg-primary-soft text-primary ring-1 ring-primary-border/60 transition hover:ring-primary"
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
          <Camera className="size-5" aria-hidden="true" />
        )}
        <span className="absolute inset-x-0 bottom-0 bg-primary/85 py-0.5 text-xs font-bold text-text-inverse opacity-0 transition group-hover:opacity-100">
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
          className="mt-1.5 block w-full text-xs font-semibold text-state-danger hover:opacity-80"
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
  const [loadingInvestor, setLoadingInvestor] = useState(Boolean(investorToLoadId));
  const [loadedInvestorId, setLoadedInvestorId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const isEditing = Boolean(editInvestorId);
  const isCreatingAdditionalInvestment = Boolean(sourceInvestorId) && !isEditing;

  useEffect(() => {
    if (!investorToLoadId) return;
    let active = true;
    queueMicrotask(() => {
      if (active) { setLoadingInvestor(true); setLoadError(false); }
    });
    getInvestor(investorToLoadId)
      .then((inv) => {
        if (!active) return;
        if (!inv) throw new Error('Inversionista no encontrado');
        setLoadedInvestorId(investorToLoadId);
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
      .catch(() => { if (active) setLoadError(true); })
      .finally(() => { if (active) setLoadingInvestor(false); });
    return () => { active = false; };
  }, [investorToLoadId, loadAttempt]);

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
      let savedId = investorToLoadId;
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
        savedId = investor.id;
        const investment = investor.investments?.[0];
        if (generateReceipt && investment) {
          receiptData = { investor, investment, continueAdding: andNew };
        }
      }
      invalidateAfterInvestorMutation({ investorId: savedId });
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
      : 'Nuevo inversionista';

  const liveName = `${form.firstName} ${form.lastName}`.trim();
  const initials =
    `${form.firstName.charAt(0)}${form.lastName.charAt(0)}`.toUpperCase() || '?';
  const activeTermLabel =
    termOptions.find((option) => option.value === form.term)?.label ?? '12 meses';

  useShortcutAction(
    'submit',
    () => {
      if (!saving && !createdReceipt) void handleSave(false);
    },
    {
      enabled: !saving && !createdReceipt && !(investorToLoadId && (loadingInvestor || loadError)),
      priority: 10,
    },
  );

  if (investorToLoadId && (loadingInvestor || (!loadError && loadedInvestorId !== investorToLoadId))) {
    return <PagePanelSkeleton variant="form" tone="investor" label="Cargando inversionista" />;
  }
  if (investorToLoadId && loadError) {
    return (
      <div className="rounded-panel bg-card p-6 shadow-card" role="alert">
        <p className="text-state-danger">No se pudo cargar el inversionista.</p>
        <button type="button" onClick={() => setLoadAttempt((attempt) => attempt + 1)}
          className="mt-4 rounded-full bg-action-primary px-4 py-2 text-action-foreground shadow-action">
          Reintentar
        </button>
      </div>
    );
  }

  const saveLabel = saving
    ? 'Guardando...'
    : isEditing
      ? 'Actualizar inversionista'
      : 'Guardar inversión';

  return (
    <div className="min-h-screen w-full min-w-0 bg-page px-4 pb-12 pt-2 font-sans text-text-primary sm:px-6 xl:px-8">
      <PolymetFormHeader
        backHref="/inversionistas"
        backLabel="Volver a inversionistas"
        title={title}
        actions={
          <>
            <button
              type="button"
              onClick={() => router.push('/inversionistas')}
              className="inline-flex h-10 items-center justify-center rounded-full border border-border-soft bg-card px-4 text-sm font-semibold text-text-secondary shadow-soft transition hover:bg-surface-subtle hover:text-text-primary"
            >
              Cancelar
            </button>
            {!isEditing && (
              <button
                type="button"
                onClick={() => handleSave(true)}
                disabled={saving}
                className="inline-flex h-10 items-center justify-center rounded-full bg-primary-soft px-4 text-sm font-semibold text-primary transition hover:bg-primary-border/60 disabled:opacity-50"
              >
                Guardar y nuevo
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSave(false)}
              disabled={saving}
              className="inline-flex h-10 items-center justify-center rounded-full bg-action-primary px-5 text-sm font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-50"
            >
              {saveLabel}
            </button>
          </>
        }
      />

      {error && (
        <div className="mb-6">
          <PolymetErrorBanner message={error} />
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <PolymetFormSection
            tone="violet"
            icon={<UserPlus className="size-5" aria-hidden="true" />}
            title="Datos del inversionista"
            action={<ProfilePhotoInput photo={photo} onPhotoChange={setPhoto} />}
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <PolymetField label="Nombres" htmlFor="inv-first" required>
                <input
                  id="inv-first"
                  value={form.firstName}
                  onChange={(e) => set('firstName', e.target.value)}
                  placeholder="Juan Carlos"
                  className={polymetInputClass}
                />
              </PolymetField>
              <PolymetField label="Apellidos" htmlFor="inv-last" required>
                <input
                  id="inv-last"
                  value={form.lastName}
                  onChange={(e) => set('lastName', e.target.value)}
                  placeholder="Pérez Montero"
                  className={polymetInputClass}
                />
              </PolymetField>
              <PolymetField label="Cédula / Documento" htmlFor="inv-cedula">
                <input
                  id="inv-cedula"
                  value={form.cedula}
                  onChange={(e) => set('cedula', maskCedula(e.target.value))}
                  placeholder="000-0000000-0"
                  className={polymetInputClass}
                  maxLength={13}
                />
              </PolymetField>
              <PolymetField label="Fecha de nacimiento" htmlFor="inv-dob">
                <input
                  id="inv-dob"
                  type="date"
                  value={form.birthDate}
                  onChange={(e) => set('birthDate', e.target.value)}
                  className={polymetInputClass}
                />
              </PolymetField>
              <PolymetField label="Nacionalidad" htmlFor="inv-nat">
                <input
                  id="inv-nat"
                  value={form.nationality}
                  onChange={(e) => set('nationality', e.target.value)}
                  placeholder="Dominicana"
                  className={polymetInputClass}
                />
              </PolymetField>
              <PolymetField label="Tipo de inversionista" className="md:col-span-2">
                <PolymetPillGroup
                  options={investorTypeOptions}
                  value={form.type}
                  onChange={(value) => set('type', value)}
                  ariaLabel="Tipo de inversionista"
                />
              </PolymetField>
            </div>

            <div className="mt-5 border-t border-border-soft pt-5">
              <p className="mb-4 text-xs font-semibold uppercase tracking-wide text-text-muted">
                Contacto y banco
              </p>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <PolymetField label="Teléfono móvil" htmlFor="inv-phone">
                  <input
                    id="inv-phone"
                    value={form.phone}
                    onChange={(e) => set('phone', maskPhone(e.target.value))}
                    placeholder="(000) 000-0000"
                    className={polymetInputClass}
                    maxLength={15}
                  />
                </PolymetField>
                <PolymetField label="Teléfono alternativo" htmlFor="inv-phone2">
                  <input
                    id="inv-phone2"
                    value={form.phone2}
                    onChange={(e) => set('phone2', maskPhone(e.target.value))}
                    placeholder="(000) 000-0000"
                    className={polymetInputClass}
                    maxLength={15}
                  />
                </PolymetField>
                <PolymetField label="Correo electrónico" htmlFor="inv-email">
                  <input
                    id="inv-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => set('email', e.target.value)}
                    placeholder="inversionista@correo.com"
                    className={polymetInputClass}
                  />
                </PolymetField>
                <PolymetField label="Banco" htmlFor="inv-bank">
                  <input
                    id="inv-bank"
                    value={form.bank}
                    onChange={(e) => set('bank', e.target.value)}
                    placeholder="Banco de la inversión"
                    className={polymetInputClass}
                  />
                </PolymetField>
              </div>
            </div>
          </PolymetFormSection>

          <PolymetFormSection
            tone="teal"
            icon={<TrendingUp className="size-5" aria-hidden="true" />}
            title="Inversión inicial y condiciones"
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <PolymetField label="Capital inicial" htmlFor="inv-capital">
                <div className="flex h-11 items-center gap-2 rounded-xl border border-transparent bg-surface-subtle px-3.5 transition focus-within:border-primary/40 focus-within:bg-card focus-within:ring-2 focus-within:ring-primary/15">
                  <span className="text-sm font-semibold text-text-muted">RD$</span>
                  <input
                    id="inv-capital"
                    inputMode="numeric"
                    value={formatIntegerAmount(form.capital)}
                    onChange={(e) => set('capital', e.target.value.replace(/\D/g, ''))}
                    placeholder="500,000"
                    className="h-full w-full min-w-0 bg-transparent text-sm font-bold tabular-nums text-text-primary outline-none placeholder:text-text-muted"
                  />
                </div>
              </PolymetField>
              <PolymetField label="Tasa mensual" htmlFor="inv-rate">
                <div className="flex h-11 items-center gap-2 rounded-xl border border-transparent bg-surface-subtle px-3.5 transition focus-within:border-primary/40 focus-within:bg-card focus-within:ring-2 focus-within:ring-primary/15">
                  <input
                    id="inv-rate"
                    type="number"
                    value={form.rate}
                    onChange={(e) => set('rate', e.target.value)}
                    placeholder="12"
                    className="h-full w-full min-w-0 bg-transparent text-sm font-bold tabular-nums text-text-primary outline-none placeholder:text-text-muted"
                  />
                  <span className="text-sm font-semibold text-text-muted">%</span>
                </div>
              </PolymetField>
              <PolymetField label="Fecha de inicio" htmlFor="inv-start">
                <DatePickerInput
                  id="inv-start"
                  value={form.startDate}
                  onChange={(value) => set('startDate', value)}
                  className={polymetInputClass}
                />
              </PolymetField>
              <PolymetField label="Plazo de la inversión" className="md:col-span-3">
                <PolymetPillGroup
                  options={termOptions}
                  value={form.term}
                  onChange={(value) => set('term', value)}
                  ariaLabel="Plazo de la inversión"
                />
              </PolymetField>
              <PolymetField
                label="Notas y observaciones"
                htmlFor="inv-notes"
                className="md:col-span-3"
              >
                <textarea
                  id="inv-notes"
                  value={form.notes}
                  onChange={(e) => set('notes', e.target.value)}
                  placeholder="Condiciones especiales, acuerdos verbales, historial previo..."
                  className={polymetTextareaClass}
                />
              </PolymetField>
            </div>
          </PolymetFormSection>
        </div>

        <div className="min-w-0 xl:sticky xl:top-[84px]">
          <section className="overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
            <div className="iwm-investor-hero-gradient relative overflow-hidden p-5 text-white">
              <span className="pointer-events-none absolute -right-8 -top-10 size-28 rounded-full bg-white/10" aria-hidden="true" />
              <span className="pointer-events-none absolute -bottom-14 right-14 size-24 rounded-full bg-white/10" aria-hidden="true" />

              <div className="relative flex items-center gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/15 text-sm font-bold text-white ring-2 ring-white/20">
                  {photo ? (
                    <span
                      aria-label="Foto del inversionista"
                      className="h-full w-full bg-cover bg-center"
                      role="img"
                      style={{ backgroundImage: `url(${photo})` }}
                    />
                  ) : (
                    initials
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">
                    {liveName || 'Nuevo inversionista'}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold capitalize">
                  {form.type}
                </span>
              </div>

              <div className="relative mt-4">
                <p className="text-xs font-medium text-white/80">Interés mensual estimado</p>
                <p className="mt-1 text-[30px] font-extrabold leading-none tracking-tight tabular-nums">
                  {liveMonthly === null ? (
                    '—'
                  ) : (
                    <ScaledMoney
                      value={liveMonthly}
                      decimals={2}
                      prefixClassName="text-white/75"
                      centsClassName="text-white/75"
                    />
                  )}
                </p>
                <p className="mt-1.5 text-xs text-white/80 tabular-nums">
                  {liveMonthly !== null ? (
                    <>
                      Capital inicial · {liveRate}% mensual
                    </>
                  ) : (
                    'Ingresa capital y tasa para proyectar'
                  )}
                </p>
              </div>

              <div className="relative mt-4 space-y-2">
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/12 px-3.5 py-2.5">
                  <span className="text-xs font-medium text-white/80">Capital inicial</span>
                  <span className="text-sm font-bold tabular-nums">
                    {liveCapital > 0 ? (
                      <ScaledMoney value={liveCapital} prefixClassName="text-white/75" />
                    ) : (
                      '—'
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/12 px-3.5 py-2.5">
                  <span className="text-xs font-medium text-white/80">Proyección anual</span>
                  <span className="text-sm font-bold tabular-nums">
                    {annualProjection === null ? (
                      '—'
                    ) : (
                      <ScaledMoney
                        value={annualProjection}
                        decimals={2}
                        prefixClassName="text-white/75"
                        centsClassName="text-white/75"
                      />
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/12 px-3.5 py-2.5">
                  <span className="text-xs font-medium text-white/80">Total al plazo</span>
                  <span className="text-sm font-bold tabular-nums">
                    {termProjection === null ? (
                      '—'
                    ) : (
                      <ScaledMoney
                        value={termProjection}
                        decimals={2}
                        prefixClassName="text-white/75"
                        centsClassName="text-white/75"
                      />
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/12 px-3.5 py-2.5">
                  <span className="text-xs font-medium text-white/80">Plazo</span>
                  <span className="text-sm font-bold tabular-nums">{activeTermLabel}</span>
                </div>
              </div>
            </div>

            <div className="bg-card p-5">
              {!isEditing && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={generateReceipt}
                  aria-label="Generar recibo"
                  onClick={() => setGenerateReceipt((prev) => !prev)}
                  className="flex w-full items-center gap-3 rounded-2xl bg-surface-subtle/80 px-3.5 py-3 text-left transition hover:bg-surface-subtle"
                >
                  <span
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"
                    aria-hidden="true"
                  >
                    <Receipt className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-bold leading-tight text-text-primary">
                      Generar recibo
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-text-muted">
                      Recibo de capital al guardar
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors',
                      generateReceipt ? 'bg-action-primary' : 'bg-border-strong-ui',
                    )}
                  >
                    <span
                      className={cn(
                        'size-5 rounded-full bg-white shadow-sm transition-transform',
                        generateReceipt ? 'translate-x-5' : 'translate-x-0',
                      )}
                    />
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleSave(false)}
                disabled={saving}
                className={cn(
                  'inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-action-primary px-5 text-sm font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-50',
                  !isEditing ? 'mt-4' : 'mt-0',
                )}
              >
                {saveLabel}
              </button>
            </div>
          </section>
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
        <PagePanelSkeleton variant="form" tone="investor" label="Cargando inversionista" />
      }
    >
      <AddInvestorForm />
    </Suspense>
  );
}
