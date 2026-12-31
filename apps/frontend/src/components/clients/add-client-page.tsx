'use client';

import {
  formatDominicanCedula,
  stripCedulaDigits,
  validateDominicanCedula,
  type ClientDetail,
} from '@inversiones/shared';
import { invalidateAfterClientMutation, invalidateAfterPayrollMutation } from '@/lib/cache-invalidation';
import { formatDop } from '@/lib/currency';
import { toast } from '@/lib/toast';

import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { addClientCard, createClient, getClient, updateClient } from '@/lib/api/clients';
import { fetchClientCache, readClientCache } from '@/lib/client-cache';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { cropClientPhotoToFace } from '@/lib/face-crop';
import {
  closeClientPhotoCaptureSession,
  createClientPhotoCaptureSession,
  getCapturedClientPhoto,
  getClientPhotoCaptureStatus,
} from '@/lib/api/client-photo-capture';
import { buildMobileCaptureUrl } from '@/lib/mobile-capture-url';
import { cn } from '@/lib/utils';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { MAX_COMPRESSED_CLIENT_PHOTO_BYTES, validateClientPhoto } from './client-photo';
import {
  getClientFormFromClient,
  getClientPayload,
  getEmptyClientForm,
  type ClientFormState,
} from './client-form';
import {
  PolymetCollapsibleSection,
  PolymetErrorBanner,
  PolymetField,
  PolymetFormHeader,
  PolymetFormSection,
  PolymetPillGroup,
  polymetInputClass,
  polymetTextareaClass,
} from '@/components/ui/polymet-form-primitives';
import {
  AlertTriangle,
  Ban,
  Banknote,
  Camera,
  CheckCircle2,
  BriefcaseBusiness,
  FileText,
  ImageIcon,
  CreditCard,
  Loader2,
  MapPin,
  Phone,
  QrCode,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react';

function maskCedula(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 10) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 10)}-${digits.slice(10)}`;
}

function formatLocal(digits: string): string {
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (value.startsWith('+1')) {
    const local = digits.startsWith('1') ? digits.slice(1) : digits;
    const formatted = formatLocal(local.slice(0, 10));
    return formatted ? `+1 ${formatted}` : '+1';
  }
  return formatLocal(digits.slice(0, 10));
}

const provinces = [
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

type SaveClientAction = 'view' | 'new-loan' | 'new-client';

function FormFooterActions({
  cancelHref,
  onSave,
  savingAction,
  disabled,
}: {
  cancelHref: string;
  onSave: (action: SaveClientAction) => void;
  savingAction: SaveClientAction | null;
  disabled: boolean;
}) {
  return (
    <section
      aria-label="Acciones para guardar cliente"
      className="flex flex-col gap-3 rounded-panel bg-card p-4 shadow-card sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-5 dark:ring-1 dark:ring-white/5"
    >
      <Link
        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-border-soft bg-card px-4 text-sm font-semibold text-text-secondary shadow-soft transition hover:bg-surface-subtle hover:text-text-primary"
        href={cancelHref}
      >
        <X className="size-4" aria-hidden="true" />
        Cancelar
      </Link>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
        <button
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-border-strong-ui bg-card px-4 text-sm font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-50"
          disabled={disabled}
          onClick={() => onSave('new-client')}
          type="button"
        >
          {savingAction === 'new-client' ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <UserPlus className="size-4 text-primary" aria-hidden="true" />
          )}
          {savingAction === 'new-client' ? 'Guardando...' : 'Guardar y nuevo cliente'}
        </button>
        <button
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-primary-border bg-primary-soft px-4 text-sm font-bold text-primary transition hover:bg-action-primary-hover hover:text-action-foreground disabled:cursor-not-allowed disabled:opacity-50"
          disabled={disabled}
          onClick={() => onSave('new-loan')}
          type="button"
        >
          {savingAction === 'new-loan' ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Banknote className="size-4" aria-hidden="true" />
          )}
          {savingAction === 'new-loan' ? 'Guardando...' : 'Guardar y nuevo préstamo'}
        </button>
        <button
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-action-primary px-5 text-sm font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          disabled={disabled}
          onClick={() => onSave('view')}
          type="button"
        >
          {savingAction === 'view' ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="size-4" aria-hidden="true" />
          )}
          {savingAction === 'view' ? 'Guardando...' : 'Guardar cliente'}
          <ShortcutBadge keys={['Mod', 'Enter']} tone="onPrimary" />
        </button>
      </div>
    </section>
  );
}

function StyledInput({
  label,
  placeholder,
  helper,
  required,
  type = 'text',
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  helper?: string;
  required?: boolean;
  type?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <PolymetField label={label} htmlFor={id} required={required} helper={helper}>
      <input
        id={id}
        className={cn(
          polymetInputClass,
          ['number', 'date', 'tel'].includes(type) && 'tabular-nums',
        )}
        placeholder={placeholder}
        required={required}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </PolymetField>
  );
}

function StyledSelect({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <PolymetField label={label} htmlFor={id}>
      <select
        id={id}
        className={polymetInputClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option || 'Seleccionar'}
          </option>
        ))}
      </select>
    </PolymetField>
  );
}

function StyledTextarea({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <PolymetField label={label} htmlFor={id}>
      <textarea
        id={id}
        className={polymetTextareaClass}
        maxLength={500}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </PolymetField>
  );
}

function ClientPhotoUploader({
  value,
  onChange,
  clientId,
}: {
  value: string;
  onChange: (value: string) => void;
  clientId?: number;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [captureToken, setCaptureToken] = useState('');
  const [captureUrl, setCaptureUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [creatingQr, setCreatingQr] = useState(false);
  const [captureError, setCaptureError] = useState('');
  const [captureReceived, setCaptureReceived] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!captureToken) return;
    let active = true;
    let receivingPhoto = false;

    async function pollCapture() {
      try {
        const session = await getClientPhotoCaptureStatus(captureToken);
        if (!active || !session.photoReady || receivingPhoto) return;
        receivingPhoto = true;
        const photo = await getCapturedClientPhoto(captureToken);
        if (!active) return;
        onChangeRef.current(photo);
        setCaptureReceived(true);
        setCaptureError('');
        setQrDataUrl('');
        setCaptureUrl('');
        setCaptureToken('');
      } catch (captureStatusError) {
        receivingPhoto = false;
        const status =
          typeof captureStatusError === 'object' &&
          captureStatusError !== null &&
          'response' in captureStatusError
            ? (captureStatusError.response as { status?: number } | undefined)?.status
            : undefined;
        if (active && (status === 404 || status === 410)) {
          setCaptureError('El enlace expiró. Genera un QR nuevo.');
          setCaptureToken('');
        }
      }
    }

    void pollCapture();
    const interval = window.setInterval(() => void pollCapture(), 1500);
    return () => {
      active = false;
      window.clearInterval(interval);
      closeClientPhotoCaptureSession(captureToken).catch(() => undefined);
    };
  }, [captureToken]);

  async function handleFile(file?: File) {
    if (!file) return;
    const validationError = validateClientPhoto(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    setProcessing(true);
    setError('');
    try {
      const compressed = await cropClientPhotoToFace(file);
      if (compressed.size > MAX_COMPRESSED_CLIENT_PHOTO_BYTES) {
        setError(
          'No se pudo reducir la fotografía lo suficiente. Selecciona una imagen más pequeña.',
        );
        setProcessing(false);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        onChangeRef.current(reader.result as string);
        setProcessing(false);
      };
      reader.onerror = () => {
        setError('No se pudo leer la fotografía seleccionada.');
        setProcessing(false);
      };
      reader.readAsDataURL(compressed);
    } catch (processingError) {
      setError(
        processingError instanceof Error
          ? processingError.message
          : 'No se pudo procesar la fotografía seleccionada.',
      );
      setProcessing(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    setDragging(false);
    handleFile(event.dataTransfer.files[0]);
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    void handleFile(event.target.files?.[0]);
    event.target.value = '';
  }

  function handleRemove() {
    onChangeRef.current('');
    setError('');
    setCaptureReceived(false);
    if (inputRef.current) inputRef.current.value = '';
  }

  async function handleCreateQr() {
    setCreatingQr(true);
    setCaptureError('');
    setCaptureReceived(false);
    let nextToken = '';
    try {
      if (captureToken) {
        await closeClientPhotoCaptureSession(captureToken).catch(() => undefined);
      }
      const session = await createClientPhotoCaptureSession(clientId);
      nextToken = session.token;
      const nextCaptureUrl = await buildMobileCaptureUrl(
        `/captura-foto-cliente/${encodeURIComponent(session.token)}`,
      );
      const QRCode = (await import('qrcode')).default;
      const nextQrDataUrl = await QRCode.toDataURL(nextCaptureUrl, {
        margin: 1,
        width: 240,
        color: { dark: '#0B8250' },
      });
      setCaptureToken(session.token);
      setCaptureUrl(nextCaptureUrl);
      setQrDataUrl(nextQrDataUrl);
    } catch {
      if (nextToken) {
        await closeClientPhotoCaptureSession(nextToken).catch(() => undefined);
      }
      setCaptureError('No se pudo generar el QR. Intenta nuevamente.');
    } finally {
      setCreatingQr(false);
    }
  }

  return (
    <section className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
      <div className="mb-5 flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
          <Camera className="size-5" aria-hidden="true" />
        </span>
        <h2 className="text-[15px] font-bold tracking-tight">Fotografía del cliente</h2>
      </div>

      {value ? (
        <div className="relative">
          <div
            aria-label="Foto del cliente"
            className="aspect-square w-full rounded-2xl bg-surface-subtle bg-contain bg-center bg-no-repeat"
            role="img"
            style={{ backgroundImage: `url(${value})` }}
          />
          <button
            aria-label="Eliminar fotografía"
            className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-card text-text-secondary shadow-soft transition hover:bg-state-danger-bg hover:text-state-danger"
            onClick={handleRemove}
            type="button"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      ) : (
        <button
          className={`flex aspect-square w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed px-3 text-center transition ${
            dragging
              ? 'border-primary bg-primary-soft'
              : 'border-primary-border bg-primary-soft/50 hover:border-primary'
          }`}
          onClick={() => inputRef.current?.click()}
          onDragLeave={() => setDragging(false)}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDrop={handleDrop}
          type="button"
        >
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-card text-primary shadow-soft">
            <ImageIcon className="h-6 w-6" />
          </span>
          <span className="mt-3 text-sm font-bold text-text-primary">Arrastra una foto aquí</span>
          <span className="mt-1 text-xs text-text-secondary">o haz clic para subir</span>
        </button>
      )}

      <input
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleChange}
        ref={inputRef}
        type="file"
      />

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-border-soft bg-card text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle disabled:opacity-50"
          disabled={processing}
          onClick={() => inputRef.current?.click()}
          type="button"
        >
          <Upload className="h-4 w-4 text-primary" />
          {processing ? 'Procesando...' : 'Subir'}
        </button>
        <button
          className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-action-primary text-xs font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-50"
          disabled={creatingQr}
          onClick={() => void handleCreateQr()}
          type="button"
        >
          {creatingQr ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <QrCode className="h-4 w-4" />
          )}
          {creatingQr ? 'Generando...' : 'Celular'}
        </button>
      </div>

      {qrDataUrl ? (
        <div className="mt-5 rounded-2xl bg-surface-subtle p-4 text-center">
          <p className="text-sm font-bold text-text-primary">Escanea para abrir la cámara</p>
          <div className="mx-auto mt-3 w-fit rounded-2xl bg-white p-3 shadow-soft">
            <Image
              alt="QR para tomar la fotografía del cliente"
              className="h-40 w-40"
              height={160}
              src={qrDataUrl}
              unoptimized
              width={160}
            />
          </div>
          <p className="mt-3 text-xs font-medium leading-5 text-text-secondary">
            Usa un teléfono conectado a la misma red. La foto aparecerá aquí automáticamente.
          </p>
          <p className="mt-2 break-all text-xs text-text-subtle">{captureUrl}</p>
        </div>
      ) : null}

      {captureReceived ? (
        <p className="mt-4 flex items-center gap-2 rounded-2xl bg-state-success-bg px-4 py-3 text-sm font-semibold text-state-success">
          <CheckCircle2 className="h-5 w-5" />
          Fotografía recibida desde el celular.
        </p>
      ) : null}

      {captureError ? (
        <p
          className="mt-4 rounded-2xl bg-state-danger-bg px-4 py-3 text-sm font-semibold text-state-danger"
          role="alert"
        >
          {captureError}
        </p>
      ) : null}

      {!value ? (
        <>
          <p className="mt-3 text-xs leading-5 text-text-secondary">
            JPG, PNG o WebP · máx. 5 MB. Una foto clara del rostro ayuda a verificar la identidad
            del cliente.
          </p>
        </>
      ) : null}
      {error ? (
        <p
          className="mt-4 rounded-2xl bg-state-danger-bg px-4 py-3 text-sm font-semibold text-state-danger"
          role="alert"
        >
          {error}
        </p>
      ) : null}
    </section>
  );
}

function ClientPreview({
  values,
  isEditing,
  clientId,
}: {
  values: ClientFormState;
  isEditing: boolean;
  clientId?: number;
}) {
  const completedSections = [
    Boolean(values.firstName && values.lastName),
    Boolean(values.phone || values.email || values.address),
    Boolean(values.incomeType || values.occupation || values.monthlyIncome),
    Boolean(values.guarantorName || values.referenceName),
    Boolean(values.notes || values.tags?.length),
  ];
  const percent = Math.round(
    (completedSections.filter(Boolean).length / completedSections.length) * 100,
  );
  const fullName = `${values.firstName} ${values.lastName}`.trim() || 'Nuevo cliente';
  const initials =
    `${values.firstName.trim()[0] || ''}${values.lastName.trim()[0] || ''}`.toUpperCase();

  return (
    <section
      aria-label="Vista previa del cliente"
      className="iwm-liquidity-gradient relative overflow-hidden rounded-panel p-5 text-white shadow-xl shadow-teal-900/20"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-6 -top-10 size-32 rounded-full bg-white/10"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 right-12 size-28 rounded-full bg-white/5"
      />
      <div className="relative flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-white/75">
          Vista previa
        </h2>
        <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-bold tabular-nums">
          {percent}% completo
        </span>
      </div>
      <div className="relative mt-5 flex items-center gap-3">
        <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/15 text-lg font-extrabold ring-2 ring-white/25">
          {values.photo ? (
            <span
              role="img"
              aria-label="Retrato del cliente"
              className="size-full bg-contain bg-center bg-no-repeat"
              style={{ backgroundImage: `url(${values.photo})` }}
            />
          ) : (
            initials || <UserRound className="size-6" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate text-base font-extrabold" title={fullName}>
            {fullName}
          </p>
          <p className="mt-0.5 text-xs text-white/75 tabular-nums">
            {isEditing ? `ID ${clientId}` : 'Nuevo expediente'}
          </p>
        </div>
      </div>
      <div
        role="progressbar"
        aria-label="Perfil completado"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="relative my-5 h-1.5 w-full overflow-hidden rounded-full bg-white/20"
      >
        <div
          className="h-full rounded-full bg-white"
          style={{ width: `${Math.max(percent, 6)}%` }}
        />
      </div>
      <div className="relative space-y-1.5 text-xs text-white/85">
        <p className="flex items-center gap-2 tabular-nums">
          <CreditCard className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{values.identification || 'Cédula pendiente'}</span>
        </p>
        <p className="flex items-center gap-2 tabular-nums">
          <Phone className="size-3.5 shrink-0" aria-hidden="true" />
          {values.phone || 'Teléfono pendiente'}
        </p>
        {values.city ? (
          <p className="flex items-center gap-2">
            <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
            {values.city}
          </p>
        ) : null}
        {values.creditLimit?.trim() && Number.isFinite(Number(values.creditLimit)) ? (
          <p className="flex items-center gap-2 tabular-nums">
            <Banknote className="size-3.5 shrink-0" aria-hidden="true" />
            Límite: {formatDop(Number(values.creditLimit), { space: true, decimals: 0 })}
          </p>
        ) : null}
      </div>
      {values.blacklisted ? (
        <div className="relative mt-3 inline-flex items-center gap-1.5 rounded-full bg-rose-500/25 px-2.5 py-1 text-xs font-bold text-white ring-1 ring-inset ring-white/25">
          <Ban className="size-3.5 shrink-0" aria-hidden="true" />
          Lista negra
        </div>
      ) : null}
      {values.tags?.length ? (
        <div className="relative mt-4 flex flex-wrap gap-1.5">
          {values.tags.map((tag) => (
            <span key={tag} className="rounded-full bg-white/15 px-2 py-0.5 text-xs">
              {tag}
            </span>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function PersonalInfoCard({
  values,
  onChange,
}: {
  values: ClientFormState;
  onChange: (field: keyof ClientFormState, value: string) => void;
}) {
  const cedulaId = useId();
  const rawCedula = values.identification.trim();
  const cedulaDigits = stripCedulaDigits(rawCedula);
  const cedulaValidation = rawCedula ? validateDominicanCedula(rawCedula) : null;
  const canQuickFormatCedula =
    cedulaDigits.length === 11 &&
    !rawCedula.includes('-') &&
    /^[0-9\s]+$/.test(rawCedula);

  return (
    <PolymetFormSection
      id="personal"
      tone="teal"
      icon={<UserRound className="size-5" />}
      title="Datos personales"
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <StyledInput
          label="Nombres"
          required
          placeholder="María Isabel"
          value={values.firstName}
          onChange={(v) => onChange('firstName', v)}
        />
        <StyledInput
          label="Apellidos"
          required
          placeholder="González Pérez"
          value={values.lastName}
          onChange={(v) => onChange('lastName', v)}
        />
        <div className="md:col-span-2">
          <PolymetField
            label="Cédula / Documento"
            htmlFor={cedulaId}
            helper={
              cedulaValidation && !cedulaValidation.valid
                ? 'Validación Módulo 10 informativa: no bloquea pasaportes ni documentos extranjeros.'
                : 'Se valida que no esté registrada (formato dominicano 000-0000000-0 o pasaporte).'
            }
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                id={cedulaId}
                className={cn(polymetInputClass, 'sm:max-w-xs tabular-nums')}
                placeholder="001-1234567-3"
                value={values.identification}
                onChange={(e) => onChange('identification', e.target.value.slice(0, 32))}
              />
              {rawCedula ? (
                <div className="flex flex-wrap items-center gap-2">
                  {cedulaValidation?.valid ? (
                    <span
                      role="status"
                      className="inline-flex items-center gap-1.5 rounded-full bg-state-success-bg px-3 py-1 text-xs font-semibold text-state-success ring-1 ring-inset ring-state-success/20"
                    >
                      <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                      Cédula válida
                    </span>
                  ) : (
                    <span
                      role="status"
                      className="inline-flex items-center gap-1.5 rounded-full bg-state-warning-bg px-3 py-1 text-xs font-semibold text-state-warning ring-1 ring-inset ring-state-warning/25"
                    >
                      <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                      {cedulaValidation?.reason ?? 'Cédula inválida'}
                    </span>
                  )}
                  {canQuickFormatCedula ? (
                    <button
                      type="button"
                      onClick={() =>
                        onChange('identification', formatDominicanCedula(values.identification))
                      }
                      className="inline-flex items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-3 py-1 text-xs font-bold text-primary transition hover:bg-action-primary-hover hover:text-action-foreground"
                    >
                      <Sparkles className="size-3 shrink-0" aria-hidden="true" />
                      Formatear
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </PolymetField>
        </div>
        <div className="grid grid-cols-1 gap-4 md:col-span-2 md:grid-cols-3">
          <StyledInput
            label="Fecha de nacimiento"
            placeholder=""
            type="date"
            value={values.birthDate}
            onChange={(v) => onChange('birthDate', v)}
          />
          <StyledSelect
            label="Estado civil"
            options={['', 'Soltero/a', 'Casado/a', 'Unión libre', 'Divorciado/a', 'Viudo/a']}
            value={values.maritalStatus}
            onChange={(v) => onChange('maritalStatus', v)}
          />
          <StyledInput
            label="Nacionalidad"
            placeholder="Dominicana"
            value={values.nationality}
            onChange={(v) => onChange('nationality', v)}
          />
        </div>
        <PolymetField label="Género" className="md:col-span-2">
          <PolymetPillGroup
            ariaLabel="Género"
            options={['Femenino', 'Masculino', 'Otro'].map((label) => ({ value: label, label }))}
            value={values.gender}
            onChange={(v) => onChange('gender', v)}
            allowDeselect
          />
        </PolymetField>
      </div>
    </PolymetFormSection>
  );
}

function CreditControlCard({
  values,
  onCreditLimitChange,
  onBlacklistedChange,
  onBlacklistReasonChange,
}: {
  values: ClientFormState;
  onCreditLimitChange: (value: string) => void;
  onBlacklistedChange: (value: boolean) => void;
  onBlacklistReasonChange: (value: string) => void;
}) {
  const creditLimitId = useId();
  const blacklistReasonId = useId();
  const isBlacklisted = Boolean(values.blacklisted);

  return (
    <PolymetFormSection
      id="control-credito"
      tone={isBlacklisted ? 'rose' : 'amber'}
      icon={<ShieldAlert className="size-5" />}
      title="Control de crédito"
      subtitle="Tope máximo de financiamiento en RD$ y bloqueo preventivo"
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <PolymetField
          label="Límite de crédito (RD$)"
          htmlFor={creditLimitId}
          helper="Déjalo vacío si el cliente no tiene tope fijo asignado."
        >
          <input
            id={creditLimitId}
            type="number"
            min="0"
            step="100"
            inputMode="decimal"
            placeholder="Ej. 150000"
            className={cn(polymetInputClass, 'tabular-nums')}
            value={values.creditLimit || ''}
            onChange={(event) => onCreditLimitChange(event.target.value)}
          />
        </PolymetField>

        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-text-secondary">
            Restricción de cartera
          </span>
          <div
            className={cn(
              'flex h-11 items-center justify-between gap-3 rounded-xl border px-3.5 transition',
              isBlacklisted
                ? 'border-state-danger/35 bg-state-danger-bg'
                : 'border-transparent bg-surface-subtle',
            )}
          >
            <span
              className={cn(
                'flex items-center gap-2 text-sm font-semibold',
                isBlacklisted ? 'text-state-danger' : 'text-text-primary',
              )}
            >
              <Ban className="size-4 shrink-0" aria-hidden="true" />
              Lista negra
            </span>
            <button
              type="button"
              role="switch"
              aria-label="Lista negra"
              aria-checked={isBlacklisted}
              onClick={() => onBlacklistedChange(!isBlacklisted)}
              className={cn(
                'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition',
                isBlacklisted ? 'bg-state-danger' : 'bg-border-strong-ui',
              )}
            >
              <span
                className={cn(
                  'inline-block size-4.5 rounded-full bg-white shadow-soft transition-transform',
                  isBlacklisted ? 'translate-x-5.5' : 'translate-x-1',
                )}
              />
            </button>
          </div>
          <p className="text-xs text-text-muted">
            Impide desembolsar nuevos préstamos mientras esté activo.
          </p>
        </div>

        {isBlacklisted ? (
          <PolymetField
            label="Motivo de bloqueo"
            htmlFor={blacklistReasonId}
            className="md:col-span-2"
          >
            <input
              id={blacklistReasonId}
              type="text"
              maxLength={240}
              placeholder="Ej. Incumplimiento reiterado o referencias no verificadas"
              className={polymetInputClass}
              value={values.blacklistReason || ''}
              onChange={(event) => onBlacklistReasonChange(event.target.value)}
            />
          </PolymetField>
        ) : null}
      </div>
    </PolymetFormSection>
  );
}

function ContactInfoCard({
  values,
  onChange,
}: {
  values: ClientFormState;
  onChange: (field: keyof ClientFormState, value: string) => void;
}) {
  return (
    <PolymetFormSection
      id="contacto"
      tone="emerald"
      icon={<Phone className="size-5" />}
      title="Contacto y dirección"
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <StyledInput
          label="Teléfono móvil"
          type="tel"
          placeholder="(809) 555-0142"
          value={values.phone}
          onChange={(v) => onChange('phone', maskPhone(v))}
        />
        <StyledInput
          label="Teléfono alternativo"
          type="tel"
          placeholder="(809) 555-0000"
          value={values.altPhone}
          onChange={(v) => onChange('altPhone', maskPhone(v))}
        />
        <div className="md:col-span-2">
          <StyledInput
            label="Correo electrónico"
            placeholder="cliente@correo.com"
            type="email"
            value={values.email}
            onChange={(v) => onChange('email', v)}
          />
        </div>
        <div>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-text-secondary">
              Dirección
            </span>
            <div className="flex items-start gap-3 rounded-xl border border-border-soft bg-surface-subtle px-3.5 focus-within:border-primary focus-within:bg-card focus-within:ring-2 focus-within:ring-primary-soft">
              <MapPin className="mt-3.5 h-4 w-4 shrink-0 text-text-subtle" />
              <input
                className="h-11 w-full bg-transparent text-sm font-medium text-text-primary outline-none placeholder:text-text-muted"
                placeholder="Calle, número, sector"
                value={values.address}
                onChange={(e) => onChange('address', e.target.value)}
              />
            </div>
          </label>
        </div>
        <StyledSelect
          label="Ciudad / Provincia"
          options={provinces}
          value={values.city || ''}
          onChange={(v) => onChange('city', v)}
        />
      </div>
    </PolymetFormSection>
  );
}

function WorkInfoCard({
  values,
  onChange,
}: {
  values: ClientFormState;
  onChange: (field: keyof ClientFormState, value: string) => void;
}) {
  return (
    <PolymetCollapsibleSection
      id="laboral"
      tone="violet"
      icon={<BriefcaseBusiness className="size-5" />}
      title="Información laboral"
      subtitle="Capacidad de pago y ocupación"
      filled={Boolean(
        values.incomeType ||
        values.occupation ||
        values.workplace ||
        values.monthlyIncome ||
        values.workTenure,
      )}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <PolymetField label="Tipo de ingreso" className="md:col-span-2">
          <PolymetPillGroup
            ariaLabel="Tipo de ingreso"
            options={['Empleado', 'Independiente', 'Negocio propio', 'Pensionado'].map((label) => ({
              value: label,
              label,
            }))}
            value={values.incomeType || ''}
            onChange={(v) => onChange('incomeType', v)}
            allowDeselect
          />
        </PolymetField>
        <StyledInput
          label="Ocupación"
          placeholder="Ej. Comerciante"
          value={values.occupation || ''}
          onChange={(v) => onChange('occupation', v)}
        />
        <StyledInput
          label="Lugar de trabajo"
          placeholder="Ej. Colmado La Esquina"
          value={values.workplace || ''}
          onChange={(v) => onChange('workplace', v)}
        />
        <StyledInput
          label="Ingreso mensual"
          placeholder="RD$ 0"
          type="number"
          value={values.monthlyIncome || ''}
          onChange={(v) => onChange('monthlyIncome', v)}
        />
        <StyledSelect
          label="Antigüedad"
          options={[
            '',
            'Menos de 6 meses',
            '6 meses a 1 año',
            '1 a 3 años',
            '3 a 5 años',
            'Más de 5 años',
          ]}
          value={values.workTenure || ''}
          onChange={(v) => onChange('workTenure', v)}
        />
      </div>
    </PolymetCollapsibleSection>
  );
}

function GuarantorCard({
  values,
  onChange,
}: {
  values: ClientFormState;
  onChange: (field: keyof ClientFormState, value: string) => void;
}) {
  return (
    <PolymetCollapsibleSection
      id="garante"
      tone="amber"
      icon={<ShieldCheck className="size-5" />}
      title="Garante y referencia"
      subtitle="Respaldo en caso de atraso"
      filled={Boolean(
        values.guarantorName ||
        values.guarantorPhone ||
        values.guarantorIdentification ||
        values.referenceName ||
        values.referencePhone ||
        values.guarantorRelation,
      )}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <StyledInput
          label="Nombre del garante"
          placeholder="Nombre completo"
          value={values.guarantorName || ''}
          onChange={(v) => onChange('guarantorName', v)}
        />
        <StyledSelect
          label="Parentesco"
          options={['', 'Familiar', 'Amigo/a', 'Cónyuge', 'Otro']}
          value={values.guarantorRelation || ''}
          onChange={(v) => onChange('guarantorRelation', v)}
        />
        <StyledInput
          label="Teléfono del garante"
          type="tel"
          placeholder="(809) 555-0000"
          value={values.guarantorPhone || ''}
          onChange={(v) => onChange('guarantorPhone', maskPhone(v))}
        />
        <StyledInput
          label="Cédula del garante"
          placeholder="000-000000-0"
          value={values.guarantorIdentification || ''}
          onChange={(v) => onChange('guarantorIdentification', maskCedula(v))}
        />
        <div className="border-t border-border-soft pt-4 md:col-span-2">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <StyledInput
              label="Referencia personal"
              placeholder="Nombre completo"
              value={values.referenceName || ''}
              onChange={(v) => onChange('referenceName', v)}
            />
            <StyledInput
              label="Teléfono de la referencia"
              type="tel"
              placeholder="(809) 555-0000"
              value={values.referencePhone || ''}
              onChange={(v) => onChange('referencePhone', maskPhone(v))}
            />
          </div>
        </div>
      </div>
    </PolymetCollapsibleSection>
  );
}

function AdditionalNotesCard({
  value,
  onChange,
  tags,
  onTagsChange,
}: {
  value: string;
  onChange: (value: string) => void;
  tags: string[];
  onTagsChange: (value: string[]) => void;
}) {
  return (
    <PolymetCollapsibleSection
      id="notas"
      tone="rose"
      icon={<FileText className="size-5" />}
      title="Notas y etiquetas"
      subtitle="Observaciones internas"
      filled={Boolean(value || tags.length > 0)}
    >
      <span className="mb-1.5 block text-xs font-semibold text-text-secondary">Etiquetas</span>
      <div className="mb-5 flex flex-wrap gap-2">
        {['Referido', 'Cliente recurrente', 'Comerciante', 'Requiere garante', 'Riesgo alto'].map(
          (tag) => (
            <button
              aria-pressed={tags.includes(tag)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${tags.includes(tag) ? 'bg-action-primary text-action-foreground shadow-sm' : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary'}`}
              key={tag}
              onClick={() =>
                onTagsChange(
                  tags.includes(tag) ? tags.filter((item) => item !== tag) : [...tags, tag],
                )
              }
              type="button"
            >
              {tag}
            </button>
          ),
        )}
      </div>
      <StyledTextarea
        label="Comentarios"
        placeholder="Información relevante para evaluar al cliente..."
        value={value}
        onChange={(next) => onChange(next.slice(0, 500))}
      />
      <p className="mt-1 text-right text-xs text-text-muted tabular-nums">{value.length}/500</p>
    </PolymetCollapsibleSection>
  );
}

const CARD_BANKS = [
  'Banreservas',
  'Popular',
  'BHD',
  'APAP',
  'Scotiabank',
  'Banesco',
  'Otro',
] as const;

interface InitialCardDraft {
  bank: string;
  last4: string;
  pin: string;
  inCustody: boolean;
}

function CollectionCardSection({
  isEditing,
  card,
  onCardChange,
}: {
  isEditing: boolean;
  card: InitialCardDraft;
  onCardChange: (patch: Partial<InitialCardDraft>) => void;
}) {
  const bankId = useId();
  const last4Id = useId();
  const pinId = useId();
  const hasCardData = Boolean(card.last4 || card.pin);

  return (
    <PolymetCollapsibleSection
      id="tarjeta-cobro"
      tone="teal"
      icon={<CreditCard className="size-5" />}
      title="Tarjeta de cobro"
      subtitle="Últimos 4 dígitos y PIN cifrado (opcional)"
      filled={hasCardData}
    >
      <div className="space-y-4">
        {isEditing ? (
          <p className="rounded-2xl bg-surface-subtle/80 px-3.5 py-2.5 text-xs text-text-secondary">
            Administra las tarjetas registradas y PIN desde la pestaña{' '}
            <span className="font-semibold text-text-primary">Tarjetas</span> en el expediente del
            cliente.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <PolymetField label="Banco" htmlFor={bankId}>
              <select
                id={bankId}
                className={polymetInputClass}
                value={card.bank}
                onChange={(event) => onCardChange({ bank: event.target.value })}
              >
                {CARD_BANKS.map((bank) => (
                  <option key={bank} value={bank}>
                    {bank}
                  </option>
                ))}
              </select>
            </PolymetField>

            <PolymetField
              label="Últimos 4 dígitos"
              htmlFor={last4Id}
              helper="Los 4 dígitos que salen en el recibo del cajero"
            >
              <input
                id={last4Id}
                inputMode="numeric"
                maxLength={4}
                autoComplete="off"
                className={`${polymetInputClass} tabular-nums`}
                placeholder="4821"
                value={card.last4}
                onChange={(event) =>
                  onCardChange({ last4: event.target.value.replace(/\D/g, '').slice(0, 4) })
                }
              />
            </PolymetField>

            <PolymetField
              label="PIN de la tarjeta (opcional)"
              htmlFor={pinId}
              helper="4 a 6 dígitos · Se guarda cifrado"
            >
              <input
                id={pinId}
                type="password"
                inputMode="numeric"
                maxLength={6}
                autoComplete="new-password"
                className={`${polymetInputClass} tabular-nums`}
                placeholder="••••"
                value={card.pin}
                onChange={(event) =>
                  onCardChange({ pin: event.target.value.replace(/\D/g, '').slice(0, 6) })
                }
              />
            </PolymetField>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-text-secondary md:col-span-3">
              <input
                type="checkbox"
                checked={card.inCustody}
                onChange={(event) => onCardChange({ inCustody: event.target.checked })}
                className="size-4 rounded border-border-soft accent-action-primary"
              />
              Tarjeta guardada en custodia en la oficina
            </label>
          </div>
        )}
      </div>
    </PolymetCollapsibleSection>
  );
}

const DEFAULT_INITIAL_CARD: InitialCardDraft = {
  bank: 'Banreservas',
  last4: '',
  pin: '',
  inCustody: true,
};

export function AddClientPage({ clientId }: { clientId?: number }) {
  const router = useRouter();
  const isEditing = clientId !== undefined;
  const returnHref = isEditing ? `/clientes/${clientId}` : '/clientes';
  const cachedClient = clientId !== undefined ? readClientCache<ClientDetail>(`client:${clientId}`) : null;
  const [form, setForm] = useState<ClientFormState>(() =>
    cachedClient ? getClientFormFromClient(cachedClient.data) : getEmptyClientForm(),
  );
  const [initialCard, setInitialCard] = useState<InitialCardDraft>(DEFAULT_INITIAL_CARD);
  const [formResetKey, setFormResetKey] = useState(0);
  const [savingAction, setSavingAction] = useState<SaveClientAction | null>(null);
  const [loading, setLoading] = useState(isEditing && !cachedClient);
  const [error, setError] = useState('');
  const formEditedRef = useRef(false);
  const saving = savingAction !== null;

  useEffect(() => {
    if (!clientId) return;
    let active = true;
    const cached = readClientCache<ClientDetail>(`client:${clientId}`);
    if (cached && !cached.stale) {
      queueMicrotask(() => {
        if (active) setLoading(false);
      });
      return () => {
        active = false;
      };
    }
    fetchClientCache(`client:${clientId}`, () => getClient(clientId), 30_000)
      .then((client) => {
        if (active && !formEditedRef.current) setForm(getClientFormFromClient(client));
      })
      .catch(() => {
        if (active && !readClientCache(`client:${clientId}`)) {
          setError('No se pudo cargar el cliente.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [clientId]);

  function updateField(field: keyof ClientFormState, value: string) {
    formEditedRef.current = true;
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSave(action: SaveClientAction = 'view') {
    setSavingAction(action);
    setError('');
    try {
      if (form.firstName.trim().length < 2 || form.lastName.trim().length < 2) {
        setError('Completa nombre y apellido con al menos 2 caracteres.');
        return;
      }

      const cardLast4 = initialCard.last4.replace(/\D/g, '');
      const cardPin = initialCard.pin.replace(/\D/g, '');
      const hasAnyCardInput = Boolean(cardLast4 || cardPin);
      if (!isEditing && hasAnyCardInput) {
        if (cardLast4.length !== 4) {
          setError('Ingresa exactamente los últimos 4 dígitos de la tarjeta.');
          return;
        }
        if (cardPin && (cardPin.length < 4 || cardPin.length > 6)) {
          setError('El PIN de la tarjeta debe tener entre 4 y 6 dígitos.');
          return;
        }
      }

      const payload = getClientPayload(form, isEditing);
      const client =
        isEditing && clientId ? await updateClient(clientId, payload) : await createClient(payload);
      if (!isEditing && cardLast4.length === 4) {
        await addClientCard(client.id, {
          bank: initialCard.bank,
          last4: cardLast4,
          inCustody: initialCard.inCustody,
          ...(cardPin ? { pin: cardPin } : {}),
        });
      }
      invalidateAfterClientMutation(client.id);
      invalidateAfterPayrollMutation();
      const savedName = `${client.firstName} ${client.lastName}`.trim();

      if (action === 'new-loan') {
        toast.success(`Cliente "${savedName}" guardado correctamente.`);
        router.push(`/prestamos/nuevo?cliente=${client.id}`);
        return;
      }

      if (action === 'new-client') {
        if (isEditing) {
          toast.success(`Cliente "${savedName}" guardado correctamente.`);
          router.push('/clientes/nuevo');
          return;
        }
        formEditedRef.current = false;
        setForm(getEmptyClientForm());
        setInitialCard(DEFAULT_INITIAL_CARD);
        setFormResetKey((prev) => prev + 1);
        toast.success(`Cliente "${savedName}" guardado correctamente.`, {
          description: 'Listo para registrar otro cliente.',
        });
        if (typeof window !== 'undefined') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }

      toast.success(`Cliente "${savedName}" guardado correctamente.`);
      router.push(`/clientes/${client.id}`);
    } catch (err: unknown) {
      let message = 'Error al guardar el cliente. Intenta de nuevo.';
      if (err && typeof err === 'object') {
        const responseData = (err as { response?: { data?: Record<string, unknown> } }).response
          ?.data;
        if (responseData) {
          if (Array.isArray(responseData.message)) message = responseData.message.join(' ');
          else if (responseData.message) message = String(responseData.message);
          else if (responseData.error) message = String(responseData.error);
        } else if ('request' in err && (err as { request?: unknown }).request) {
          message =
            'No se pudo conectar con el servidor. Verifica tu conexión e inténtalo de nuevo.';
        }
      }
      setError(message);
    } finally {
      setSavingAction(null);
    }
  }

  useShortcutAction(
    'submit',
    () => {
      if (!saving && !loading) void handleSave('view');
    },
    { enabled: !loading && !saving, priority: 10 },
  );

  return (
    <main className="min-h-screen w-full min-w-0 bg-page px-4 pb-12 pt-2 font-sans text-text-primary sm:px-6 xl:px-8">
      <PolymetFormHeader
        backHref={returnHref}
        backLabel={isEditing ? 'Volver al cliente' : 'Volver a clientes'}
        title={isEditing ? 'Editar cliente' : 'Nuevo cliente'}
      />
      {error ? (
        <div className="mb-6">
          <PolymetErrorBanner message={error} />
        </div>
      ) : null}
      {loading ? (
        <div
          role="status"
          aria-label="Cargando cliente"
          aria-busy="true"
          className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]"
        >
          <span className="sr-only">Cargando cliente...</span>
          <div aria-hidden="true" className="min-w-0 space-y-6">
            {[0, 1].map((section) => (
              <div
                key={section}
                className="rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5"
              >
                <div className="mb-5 flex items-center gap-3">
                  <SkeletonBone className="size-10 rounded-full" />
                  <SkeletonBone className="h-4 w-40 rounded-full" />
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {Array.from({ length: 6 }, (_, field) => (
                    <div key={field} className="space-y-2">
                      <SkeletonBone className="h-3 w-24 rounded-full" />
                      <SkeletonBone className="h-11 rounded-xl" />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div aria-hidden="true" className="space-y-6">
            <SkeletonBone className="h-60 rounded-panel" />
            <div className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
              <SkeletonBone className="mb-5 h-10 w-3/4 rounded-full" />
              <SkeletonBone className="aspect-square rounded-2xl" />
              <SkeletonBone className="mt-4 h-10 rounded-full" />
            </div>
          </div>
        </div>
      ) : (
        <div
          key={formResetKey}
          className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]"
        >
          <div className="min-w-0 space-y-6">
            <PersonalInfoCard values={form} onChange={updateField} />
            <ContactInfoCard values={form} onChange={updateField} />
            <CreditControlCard
              values={form}
              onCreditLimitChange={(value) => updateField('creditLimit', value)}
              onBlacklistedChange={(blacklisted) => {
                formEditedRef.current = true;
                setForm((prev) => ({ ...prev, blacklisted }));
              }}
              onBlacklistReasonChange={(value) => updateField('blacklistReason', value)}
            />
            <CollectionCardSection
              isEditing={isEditing}
              card={initialCard}
              onCardChange={(patch) => setInitialCard((prev) => ({ ...prev, ...patch }))}
            />
            <WorkInfoCard values={form} onChange={updateField} />
            <GuarantorCard values={form} onChange={updateField} />
            <AdditionalNotesCard
              value={form.notes}
              onChange={(v) => updateField('notes', v)}
              tags={form.tags || []}
              onTagsChange={(tags) => setForm((prev) => ({ ...prev, tags }))}
            />
            <FormFooterActions
              cancelHref={returnHref}
              onSave={(action) => void handleSave(action)}
              savingAction={savingAction}
              disabled={saving || loading}
            />
          </div>
          <aside aria-label="Perfil del cliente" className="space-y-6 xl:sticky xl:top-[84px]">
            <ClientPreview values={form} isEditing={isEditing} clientId={clientId} />
            <ClientPhotoUploader
              clientId={clientId}
              value={form.photo}
              onChange={(v) => updateField('photo', v)}
            />
          </aside>
        </div>
      )}
    </main>
  );
}
