'use client';

import { PagePanelSkeleton, SkeletonBone } from '@/components/ui/polymet-skeleton';

import Image from 'next/image';
import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  ArrowDownLeft,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  CalendarClock,
  Check,
  ChevronDown,
  CreditCard,
  Download,
  FileText,
  Landmark,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Phone,
  Plus,
  QrCode,
  ReceiptText,
  Upload,
  X,
} from 'lucide-react';
import type {
  DocumentItem,
  InvestorInvestmentDetail,
  InvestorInvestmentMovementItem,
  InvestorInvestmentSummary,
  InvestorItem,
} from '@inversiones/shared';
import { formatInvestmentCode, formatInvestorCode } from '@/lib/codes';
import { usePermissions } from '@/lib/use-permissions';
import { investmentPaymentStatusVisuals } from '@/lib/investment-payment-status';
import { toast } from '@/lib/toast';
import { invalidateAfterInvestorMutation } from '@/lib/cache-invalidation';
import { getInvestor, updateInvestor } from '@/lib/api/investors';
import { addInvestmentCapital, getInvestment } from '@/lib/api/investments';
import {
  closeDocumentCaptureSession,
  createDocument,
  createDocumentCaptureSession,
  downloadDocument,
  getDocuments,
  viewDocument,
} from '@/lib/api/documents';
import { buildMobileCaptureUrl } from '@/lib/mobile-capture-url';
import { formatDop } from '@/lib/currency';
import {
  fetchClientCache,
  readClientCache,
  revalidateClientCacheKey,
  writeClientCache,
} from '@/lib/client-cache';
import { useCacheRevalidationVersion } from '@/lib/use-client-cache';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { appendDocumentUploadFiles } from '@/lib/document-image-processing';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { getInvestorOverview, getScheduledWithdrawalTiming } from './investors-panel.helpers';
import {
  buildInvestmentMonthStrip,
  buildInvestorHistoryFeed,
  formatInvestorSince,
  getInvestorCutDaysLabel,
  getNextInvestorCut,
  type InvestorHistoryEntry,
} from './investor-detail.helpers';
import { PaymentReceiptModal } from './payment-receipt-modal';
import { CapitalAdditionReceiptModal } from './capital-addition-receipt-modal';
import { QuickNewInvestmentModal } from './quick-new-investment-modal';
import { InvestmentReceiptModal } from './investment-receipt-modal';
import { ScheduleWithdrawalModal } from './schedule-withdrawal-modal';

type InvestmentDetails = Record<string, InvestorInvestmentDetail | undefined>;
interface CapitalReceipt {
  movement: InvestorInvestmentMovementItem;
  investment: InvestorInvestmentDetail;
  previousCapital: number;
  previousMonthlyPayment: number;
  resultingCapital?: number;
  resultingMonthlyPayment?: number;
}

const statusLabels: Record<string, string> = {
  ACTIVE: 'Activo',
  PAUSED: 'Pausado',
  WITHDRAWN: 'Retirado',
};
const monthSlotClasses = {
  paid: 'bg-action-primary text-action-foreground',
  pending: 'bg-rose-500 text-white shadow-md shadow-rose-500/30',
  upcoming:
    'border-2 border-dashed border-amber-400 bg-amber-400/10 text-amber-700 dark:text-amber-300',
  inactive: 'bg-surface-subtle text-text-muted/40',
};
const menuItemClass =
  'flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-text-secondary outline-none data-[highlighted]:bg-surface-subtle data-[highlighted]:text-text-primary data-[disabled]:pointer-events-none data-[disabled]:opacity-40';
const inputClass =
  'mt-1.5 w-full rounded-xl border border-border-soft bg-surface-subtle px-3 py-2.5 text-sm text-text-primary';
const fmtShortDate = (value: string) =>
  new Date(value).toLocaleDateString('es-DO', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });

function initialsOf(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase();
}

function paymentMethodLabel(method?: string) {
  if (!method?.trim()) return 'Sin método registrado';
  const labels: Record<string, string> = {
    cash: 'Efectivo',
    efectivo: 'Efectivo',
    transfer: 'Transferencia',
    transferencia: 'Transferencia',
    bank_transfer: 'Transferencia',
    check: 'Cheque',
    cheque: 'Cheque',
  };
  return labels[method.toLowerCase()] ?? method;
}

function InvestorDocumentQrModal({
  investorId,
  initialDocumentIds,
  onClose,
  onDocumentsUpdated,
}: {
  investorId: string;
  initialDocumentIds: string[];
  onClose: () => void;
  onDocumentsUpdated: (documents: DocumentItem[]) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [captureUrl, setCaptureUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [limitLabel, setLimitLabel] = useState('');
  const [error, setError] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [receivedDocs, setReceivedDocs] = useState<string[]>([]);
  const tokenRef = useRef('');
  const seenIdsRef = useRef(new Set(initialDocumentIds));

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const session = await createDocumentCaptureSession({ investorId });
        if (cancelled) {
          await closeDocumentCaptureSession(session.token).catch((closeError) => {
            console.error('Error al cerrar sesión de captura cancelada:', closeError);
          });
          return;
        }
        tokenRef.current = session.token;
        const nextCaptureUrl = await buildMobileCaptureUrl(
          `/captura-documento/${encodeURIComponent(session.token)}`,
        );
        const QRCode = (await import('qrcode')).default;
        const brandColor =
          typeof window !== 'undefined'
            ? getComputedStyle(document.documentElement).getPropertyValue('--brand-600').trim()
            : '';
        const nextQrDataUrl = await QRCode.toDataURL(nextCaptureUrl, {
          margin: 1,
          width: 240,
          ...(brandColor ? { color: { dark: brandColor } } : {}),
        });
        if (cancelled) return;
        setCaptureUrl(nextCaptureUrl);
        setQrDataUrl(nextQrDataUrl);
        setLimitLabel(
          session.maxUploads
            ? `${session.uploadCount ?? 0}/${session.maxUploads} documentos permitidos`
            : '',
        );
        setError('');
      } catch (sessionError) {
        console.error('Error al crear sesión de captura de documentos:', sessionError);
        if (!cancelled) setError('No se pudo generar el código QR. Inténtalo de nuevo.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      const token = tokenRef.current;
      tokenRef.current = '';
      if (token) {
        closeDocumentCaptureSession(token).catch((closeError) => {
          console.error('Error al cerrar sesión de captura de documentos:', closeError);
        });
      }
    };
  }, [investorId, retryKey]);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    const seen = seenIdsRef.current;
    const poll = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const docs = await getDocuments(undefined, investorId);
        if (cancelled) return;
        const fresh = docs.filter((doc) => !seen.has(doc.id));
        if (fresh.length > 0) {
          for (const doc of fresh) seen.add(doc.id);
          setReceivedDocs((current) => [
            ...fresh.map((doc) => doc.name),
            ...current,
          ].slice(0, 3));
        }
        onDocumentsUpdated(docs);
      } catch {
        // Transient polling errors are retried on the next tick.
      } finally {
        inFlight = false;
      }
    };
    void poll();
    const interval = window.setInterval(() => {
      void poll();
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [investorId, onDocumentsUpdated]);

  function handleClose() {
    const token = tokenRef.current;
    tokenRef.current = '';
    if (token) {
      closeDocumentCaptureSession(token).catch((closeError) => {
        console.error('Error al cerrar sesión de captura de documentos:', closeError);
      });
    }
    onClose();
  }

  function handleRetry() {
    setLoading(true);
    setError('');
    setCaptureUrl('');
    setQrDataUrl('');
    setLimitLabel('');
    setRetryKey((value) => value + 1);
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) handleClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/40 backdrop-blur-xs" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[20px] border border-border-soft bg-card p-6 text-text-primary shadow-modal">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="text-lg font-extrabold tracking-tight">
                Subir con QR
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs leading-relaxed text-text-muted">
                Escanea el código con tu teléfono y toma la foto del documento.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Cerrar captura con QR"
                className="flex size-8 shrink-0 items-center justify-center rounded-full text-text-muted transition hover:bg-surface-subtle hover:text-text-primary"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          {loading ? (
            <div
              role="status"
              aria-label="Generando código QR"
              className="mt-5 flex flex-col items-center justify-center gap-3 rounded-2xl bg-surface-subtle px-4 py-10 text-center"
            >
              <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
              <p className="text-xs font-semibold text-text-secondary">
                Generando código QR…
              </p>
            </div>
          ) : error ? (
            <div className="mt-5 space-y-4">
              <p
                role="alert"
                className="rounded-2xl bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
              >
                {error}
              </p>
              <div className="flex justify-end gap-2">
                <Dialog.Close asChild>
                  <button
                    type="button"
                    className="h-10 rounded-full border border-border-soft px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
                  >
                    Cerrar
                  </button>
                </Dialog.Close>
                <button
                  type="button"
                  onClick={handleRetry}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-action-primary px-5 text-xs font-bold text-action-foreground transition hover:bg-action-primary-hover"
                >
                  Reintentar
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              {receivedDocs.length > 0 && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-2xl bg-state-success-bg px-3.5 py-2.5 text-xs font-semibold text-state-success"
                >
                  <Check className="size-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 truncate">
                    Documento recibido: {receivedDocs[0]}
                    {receivedDocs.length > 1 ? ` (+${receivedDocs.length - 1})` : ''}
                  </span>
                </div>
              )}
              <div className="flex flex-col items-center rounded-2xl border border-border-soft bg-surface-subtle p-4 text-center">
                {qrDataUrl && (
                  <Image
                    alt="QR para capturar documentos del inversionista"
                    className="size-52 rounded-xl bg-card"
                    height={208}
                    src={qrDataUrl}
                    unoptimized
                    width={208}
                  />
                )}
                {captureUrl && (
                  <a
                    href={captureUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2.5 block w-full break-all text-xs font-semibold text-primary hover:underline"
                  >
                    {captureUrl}
                  </a>
                )}
                {limitLabel && (
                  <p className="mt-1 text-xs font-medium text-text-muted tabular-nums">
                    {limitLabel}
                  </p>
                )}
                <p className="mt-3 text-xs font-semibold text-text-primary">
                  El sistema recorta y aplana automáticamente el documento
                </p>
                <p className="mt-1 text-xs leading-relaxed text-text-muted">
                  Los documentos capturados aparecerán aquí automáticamente mientras esta
                  ventana esté abierta.
                </p>
              </div>
              <div className="flex justify-end">
                <Dialog.Close asChild>
                  <button
                    type="button"
                    className="h-10 rounded-full border border-border-soft px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle"
                  >
                    Cerrar
                  </button>
                </Dialog.Close>
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function InvestorDetailPage({ investorId }: { investorId: string }) {
  return <InvestorDetailContent key={investorId} investorId={investorId} />;
}

function InvestorDetailContent({ investorId }: { investorId: string }) {
  const [data, setData] = useState<InvestorItem | null>(
    () =>
      readClientCache<InvestorItem>(`investor:${investorId}`)?.data ??
      readClientCache<InvestorItem[]>('investors')?.data.find((item) => item.id === investorId) ??
      null,
  );
  const [loading, setLoading] = useState(!data);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const { can } = usePermissions();
  const canManageInvestors = can('investors.manage');
  const canPayInterest = can('investors.payInterest');
  const canExportReports = can('reports.export');
  const canUploadDocs = can('documents.upload');
  const investorCacheVersion = useCacheRevalidationVersion(`investor:${investorId}`);
  const detailsCacheVersion = useCacheRevalidationVersion([`investor-investment-details:${investorId}`, 'investment:']);
  const docsCacheVersion = useCacheRevalidationVersion(`investor-docs:${investorId}`);
  const handledDetailsVersionRef = useRef(0);
  const [detailsById, setDetailsById] = useState<InvestmentDetails>(
    () =>
      readClientCache<InvestmentDetails>(`investor-investment-details:${investorId}`)?.data ?? {},
  );
  const [loadingDetails, setLoadingDetails] = useState(
    () => !readClientCache(`investor-investment-details:${investorId}`),
  );
  const [detailsError, setDetailsError] = useState(false);
  const [detailsAttempt, setDetailsAttempt] = useState(0);
  const [documents, setDocuments] = useState<DocumentItem[]>(
    () => readClientCache<DocumentItem[]>(`investor-docs:${investorId}`)?.data ?? [],
  );
  const [documentsLoaded, setDocumentsLoaded] = useState(() =>
    Boolean(readClientCache<DocumentItem[]>(`investor-docs:${investorId}`)),
  );
  const [documentLoadError, setDocumentLoadError] = useState(false);
  const [documentAttempt, setDocumentAttempt] = useState(0);
  const [documentError, setDocumentError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [newInvestmentOpen, setNewInvestmentOpen] = useState(false);
  const [newInvestmentReceipt, setNewInvestmentReceipt] = useState<InvestorInvestmentSummary | null>(null);
  const [schedulePickerOpen, setSchedulePickerOpen] = useState(false);
  const [qrCaptureOpen, setQrCaptureOpen] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'interest' | 'capital'>('all');
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [paymentReceipt, setPaymentReceipt] = useState<InvestorHistoryEntry | null>(null);
  const [capitalReceipt, setCapitalReceipt] = useState<CapitalReceipt | null>(null);
  const [capitalModalInvestment, setCapitalModalInvestment] =
    useState<InvestorInvestmentSummary | null>(null);
  const [scheduleModalInvestment, setScheduleModalInvestment] =
    useState<InvestorInvestmentSummary | null>(null);
  const [capitalAmount, setCapitalAmount] = useState('');
  const [movementDate, setMovementDate] = useState(today);
  const [capitalNotes, setCapitalNotes] = useState('');
  const [savingCapital, setSavingCapital] = useState(false);
  const capitalBusy = useRef(false);
  const capitalOpener = useRef<HTMLElement | null>(null);
  const [capitalError, setCapitalError] = useState<string | null>(null);
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  const handleQrDocuments = useCallback(
    (docs: DocumentItem[]) => {
      setDocuments(docs);
      setDocumentsLoaded(true);
      setDocumentLoadError(false);
      writeClientCache(`investor-docs:${investorId}`, docs, 30_000);
    },
    [investorId],
  );

  useEffect(() => {
    let cancelled = false;
    const key = `investor:${investorId}`;
    const cached = readClientCache<InvestorItem>(key);
    if (cached && !cached.stale) return;
    fetchClientCache(key, () => getInvestor(investorId), 30_000)
      .then((investor) => {
        if (!cancelled) {
          setData(investor);
          setLoadError(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [investorId, loadAttempt, investorCacheVersion]);

  const investmentIds = data
    ? (data.investments ?? []).map((investment) => investment.id).join('|')
    : undefined;
  useEffect(() => {
    if (investmentIds === undefined) return;
    let cancelled = false;
    const ids = investmentIds ? investmentIds.split('|') : [];
    const key = `investor-investment-details:${investorId}`;
    const detailsRevalidated = detailsCacheVersion !== handledDetailsVersionRef.current;
    handledDetailsVersionRef.current = detailsCacheVersion;
    const cached = readClientCache<InvestmentDetails>(key);
    if (!detailsRevalidated && cached && !cached.stale && ids.every((id) => cached.data[id])) {
      queueMicrotask(() => {
        if (cancelled) return;
        setDetailsById(cached.data);
        setDetailsError(false);
        setLoadingDetails(false);
      });
      return () => { cancelled = true; };
    }
    const request = fetchClientCache(
      key,
      async () => {
        const details = await Promise.all(ids.map((id) => getInvestment(id)));
        for (const detail of details) {
          writeClientCache(`investment:${detail.id}`, detail, 300_000);
        }
        return Object.fromEntries(details.map((detail) => [detail.id, detail]));
      },
      30_000,
    );
    const hasCachedDetails = Boolean(cached && (ids.length === 0 || Object.keys(cached.data).length > 0));
    queueMicrotask(() => {
      if (!cancelled && !hasCachedDetails && ids.length > 0) {
        setLoadingDetails(true);
      }
    });
    request
      .then((details) => {
        if (!cancelled) {
          setDetailsById(details);
          setDetailsError(false);
        }
      })
      .catch(() => {
        if (!cancelled) setDetailsError(true);
      })
      .finally(() => {
        if (!cancelled) setLoadingDetails(false);
      });
    return () => {
      cancelled = true;
    };
  }, [investmentIds, investorId, detailsAttempt, detailsCacheVersion]);

  useEffect(() => {
    let cancelled = false;
    const key = `investor-docs:${investorId}`;
    const cached = readClientCache<DocumentItem[]>(key);
    if (cached && !cached.stale) return;
    fetchClientCache(key, () => getDocuments(undefined, investorId), 30_000)
      .then((docs) => {
        if (!cancelled) {
          setDocuments(docs);
          setDocumentsLoaded(true);
          setDocumentLoadError(false);
        }
      })
      .catch(() => {
        if (!cancelled) setDocumentLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [investorId, documentAttempt, docsCacheVersion]);

  function refreshInvestorData() {
    invalidateAfterInvestorMutation({ investorId });
    setLoadAttempt((attempt) => attempt + 1);
    setDetailsAttempt((attempt) => attempt + 1);
  }

  useShortcutAction(
    'new',
    () => setNewInvestmentOpen(true),
    {
      enabled:
        Boolean(data) &&
        !newInvestmentOpen &&
        !capitalModalInvestment &&
        !scheduleModalInvestment,
    },
  );

  function openAddCapitalModal(investment: InvestorInvestmentSummary) {
    if (investment.status !== 'ACTIVE') return;
    const focused = document.activeElement;
    capitalOpener.current =
      focused instanceof HTMLElement
        ? (focused
            .closest('article')
            ?.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]') ?? focused)
        : null;
    setCapitalAmount('');
    setCapitalNotes('');
    setMovementDate(today());
    setCapitalError(null);
    setCapitalModalInvestment(investment);
  }

  async function handleAddCapital(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!capitalModalInvestment || capitalBusy.current) return;
    const amount = Number(capitalAmount);
    if (!Number.isFinite(amount) || amount <= 0 || !movementDate) {
      setCapitalError('Ingresa un monto válido mayor a cero y la fecha del movimiento.');
      return;
    }
    capitalBusy.current = true;
    setSavingCapital(true);
    setCapitalError(null);
    try {
      const before = await getInvestment(capitalModalInvestment.id);
      if (before.status !== 'ACTIVE') {
        setCapitalError('Esta inversión ya no está activa. Actualiza el estado de cuenta.');
        refreshInvestorData();
        return;
      }
      const updated = await addInvestmentCapital(before.id, {
        amount,
        movementDate,
        notes: capitalNotes.trim() || undefined,
      });
      const oldIds = new Set(before.movements?.map((movement) => movement.id));
      const movement = updated.movements
        ?.filter(
          (item) =>
            item.type === 'CAPITAL_ADDITION' &&
            !oldIds.has(item.id) &&
            Number(item.amount) === amount &&
            item.movementDate.slice(0, 10) === movementDate,
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      setCapitalModalInvestment(null);
      setDetailsById((current) => ({ ...current, [updated.id]: updated }));
      refreshInvestorData();
      if (movement) {
        setCapitalReceipt({
          movement,
          investment: updated,
          previousCapital: Number(before.capital),
          previousMonthlyPayment: Number(before.monthlyPayment),
          resultingCapital: Number(updated.capital),
          resultingMonthlyPayment: Number(updated.monthlyPayment),
        });
      } else {
        toast.info('El capital se registró.', {
          description: 'El comprobante estará disponible al actualizar el historial.',
        });
      }
    } catch {
      refreshInvestorData();
      setCapitalError(
        'No se pudo confirmar la suma de capital. Revisa el historial antes de volver a intentarlo.',
      );
    } finally {
      capitalBusy.current = false;
      setSavingCapital(false);
    }
  }

  async function saveNote() {
    if (savingNote) return;
    setSavingNote(true);
    setNoteError(null);
    try {
      const updated = await updateInvestor(investorId, { notes: noteDraft.trim() });
      // PATCH may omit the investment collection; preserve the loaded account data.
      if (data) {
        const next = { ...data, notes: updated.notes ?? noteDraft.trim() };
        setData(next);
        writeClientCache(`investor:${investorId}`, next, 30_000);
      }
      revalidateClientCacheKey('investors');
      setEditingNote(false);
    } catch {
      setNoteError('No se pudo guardar la nota. Intenta de nuevo.');
    } finally {
      setSavingNote(false);
    }
  }

  async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file || uploading) return;
    setUploading(true);
    setDocumentError(null);
    try {
      const formData = new FormData();
      await appendDocumentUploadFiles(formData, file);
      formData.append('name', file.name);
      formData.append('category', 'general');
      formData.append('investorId', investorId);
      const created = await createDocument(formData);
      revalidateClientCacheKey(`investor-docs:${investorId}`);
      setDocuments((current) => [created, ...current.filter((doc) => doc.id !== created.id)]);
      setDocumentAttempt((attempt) => attempt + 1);
    } catch {
      setDocumentError('No se pudo subir el documento. Intenta de nuevo.');
    } finally {
      setUploading(false);
      input.value = '';
    }
  }

  function exportStatement() {
    const rows = [
      ['Inversión', 'Capital', 'Interés mensual', 'Pagado', 'Pendiente', 'Próximo vencimiento'],
      ...(data?.investments ?? []).map((investment) => [
        formatInvestmentCode(investment.code),
        investment.capital,
        investment.monthlyPayment,
        investment.totalPaid ?? 0,
        investment.pendingAmount ?? 0,
        investment.nextDueDate ? fmtShortDate(investment.nextDueDate) : '',
      ]),
    ];
    const csv = rows
      .map((row) =>
        row
          .map(
            (value) =>
              `"${(/^[=+@-]/.test(String(value)) ? "'" : '') + String(value).replaceAll('"', '""')}"`,
          )
          .join(','),
      )
      .join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `Estado_${data?.code ? formatInvestorCode(data.code) : 'inversionista'}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function openHistoryReceipt(entry: InvestorHistoryEntry) {
    if (entry.payment) {
      setPaymentReceipt(entry);
      return;
    }
    if (entry.movement?.type !== 'CAPITAL_ADDITION' || !entry.investmentDetail) return;
    const investment = entry.investmentDetail;
    const movements = [...(investment.movements ?? [])].sort(
      (a, b) =>
        a.movementDate.localeCompare(b.movementDate) ||
        a.createdAt.localeCompare(b.createdAt) ||
        a.id.localeCompare(b.id),
    );
    const index = movements.findIndex((movement) => movement.id === entry.movement?.id);
    const remainingChange = movements
      .slice(Math.max(0, index))
      .reduce(
        (sum, movement) =>
          sum + (movement.type === 'CAPITAL_ADDITION' ? 1 : -1) * Number(movement.amount),
        0,
      );
    // Rewind later movements so an older receipt keeps its historical balances.
    const previousCapital =
      index >= 0
        ? Number(investment.capital) - remainingChange
        : (entry.previousCapital ?? Number(investment.capital) - Number(entry.movement.amount));
    const resultingCapital = previousCapital + Number(entry.movement.amount);
    setCapitalReceipt({
      movement: entry.movement,
      investment,
      previousCapital,
      previousMonthlyPayment: Number(
        ((previousCapital * Number(investment.rate)) / 100).toFixed(2),
      ),
      resultingCapital,
      resultingMonthlyPayment: Number(
        ((resultingCapital * Number(investment.rate)) / 100).toFixed(2),
      ),
    });
  }

  if (!data && loading)
    return (
      <PagePanelSkeleton variant="detail" tone="investor" label="Cargando inversionista" />
    );

  if (!data)
    return (
      <div className="min-h-screen w-full min-w-0 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6 xl:px-8">
        <div className="rounded-panel bg-card p-10 text-center shadow-card">
          <p role={loadError ? 'alert' : 'status'} className="text-sm font-semibold">
            {loadError ? 'No se pudo cargar el inversionista.' : 'Inversionista no encontrado.'}
          </p>
          {loadError && (
            <button
              type="button"
              onClick={refreshInvestorData}
              className="mt-4 rounded-full bg-action-primary px-4 py-2 text-xs font-bold text-action-foreground"
            >
              Reintentar
            </button>
          )}
          <Link href="/inversionistas" className="mt-4 block text-xs font-bold text-primary">
            Volver a inversionistas
          </Link>
        </div>
      </div>
    );

  const investments = data.investments ?? [];
  const activeInvestments = investments.filter((investment) => investment.status === 'ACTIVE');
  const pendingInvestments = activeInvestments.filter(
    (investment) => (investment.pendingMonths ?? 0) > 0,
  );
  const primaryPayableInvestment = pendingInvestments[0] ?? activeInvestments[0];
  const capital = Number(data.totalCapital ?? data.capital ?? 0);
  const monthlyReturn = Number(data.totalMonthlyReturn ?? data.monthlyPayment ?? 0);
  const pendingTotal = activeInvestments.reduce(
    (sum, investment) => sum + Number(investment.pendingAmount ?? 0),
    0,
  );
  const pendingMonths = activeInvestments.reduce(
    (sum, investment) => sum + (investment.pendingMonths ?? 0),
    0,
  );
  const gainsPaid = data.totalGainsPaid === undefined ? null : Number(data.totalGainsPaid);
  const rate = getInvestorOverview([data]).rate;
  const status = { label: statusLabels[data.status] ?? data.status };
  const sinceLabel = formatInvestorSince(data.createdAt);
  const phoneDigits = data.phone?.replace(/\D/g, '') ?? '';
  const normalizedPhone =
    phoneDigits.length === 10 && /^(809|829|849)/.test(phoneDigits)
      ? `1${phoneDigits}`
      : phoneDigits;
  const waPhone = /^1(?:809|829|849)\d{7}$/.test(normalizedPhone) ? normalizedPhone : '';
  const nextCut = getNextInvestorCut(investments);
  const cutDaysLabel = getInvestorCutDaysLabel(investments);
  const history = buildInvestorHistoryFeed(investments, detailsById);
  const filteredHistory = history.filter(
    (entry) => historyFilter === 'all' || entry.kind === historyFilter,
  );
  const visibleHistory = showAllHistory ? filteredHistory : filteredHistory.slice(0, 7);
  const latestPayment = history.find((entry) => entry.payment)?.payment;
  const preferredMethod = latestPayment
    ? paymentMethodLabel(latestPayment.paymentMethod)
    : loadingDetails
      ? 'Cargando...'
      : detailsError
        ? 'No disponible'
        : 'Sin método registrado';
  const rateInvestments = activeInvestments.length ? activeInvestments : investments;
  const maxRate = Math.max(0, ...rateInvestments.map((investment) => Number(investment.rate))) || 1;

  return (
    <div className="min-h-screen w-full min-w-0 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6 xl:px-8">
      <Link
        href="/inversionistas"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted transition hover:text-primary"
      >
        <ArrowLeft className="size-3.5" /> Inversionistas
      </Link>

      <header className="iwm-investor-hero-gradient relative mt-4 overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-violet-600/20 md:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 size-72 rounded-full bg-white/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 right-40 size-48 rounded-full bg-white/8"
        />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            {data.photo ? (
              <div
                role="img"
                aria-label={data.name}
                className="size-16 shrink-0 rounded-[22px] bg-cover bg-center ring-4 ring-white/15"
                style={{ backgroundImage: `url(${JSON.stringify(data.photo)})` }}
              />
            ) : (
              <div className="flex size-16 shrink-0 items-center justify-center rounded-[22px] bg-white/20 text-lg font-bold text-white ring-4 ring-white/15">
                {initialsOf(data.name)}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold tracking-tight text-white [overflow-wrap:anywhere]">
                  {data.name}
                </h1>
                <span className="rounded-full bg-white/20 px-3 py-0.5 text-xs font-bold text-white backdrop-blur-xs tabular-nums">
                  {pendingMonths > 0
                    ? `${pendingMonths} ${pendingMonths === 1 ? 'mes pendiente' : 'meses pendientes'}`
                    : status.label}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/80">
                {data.phone && (
                  <a
                    href={`tel:${data.phone}`}
                    className="inline-flex items-center gap-1.5 tabular-nums hover:text-white"
                  >
                    <Phone className="size-3.5 shrink-0" /> {data.phone}
                  </a>
                )}
                {data.cedula && (
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <CreditCard className="size-3.5 shrink-0" /> {data.cedula}
                  </span>
                )}
                {sinceLabel && <span>Inversionista desde {sinceLabel}</span>}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {waPhone && (
              <a
                href={`https://wa.me/${waPhone}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 text-xs font-semibold text-white transition hover:bg-white/20"
              >
                <MessageCircle className="size-4" /> WhatsApp
              </a>
            )}
            {(canManageInvestors || canPayInterest) && (
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button
                    type="button"
                    className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-xs font-bold text-violet-700 shadow-md transition hover:bg-white/95"
                  >
                    Acciones
                    <ChevronDown className="size-4" aria-hidden="true" />
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content
                    align="end"
                    sideOffset={6}
                    className="z-50 min-w-[210px] rounded-[20px] border border-border-soft bg-card p-1.5 shadow-modal"
                  >
                    {canPayInterest && (
                      <DropdownMenu.Item asChild>
                        <Link
                          href={
                            primaryPayableInvestment
                              ? `/inversionistas/${investorId}/pagar?investmentId=${primaryPayableInvestment.id}`
                              : `/inversionistas/${investorId}/pagar`
                          }
                          className={menuItemClass}
                        >
                          <ReceiptText className="size-4 shrink-0 text-primary" aria-hidden="true" />
                          Pagar intereses
                        </Link>
                      </DropdownMenu.Item>
                    )}
                    {canManageInvestors && (
                      <DropdownMenu.Item
                        onSelect={() => setNewInvestmentOpen(true)}
                        className={menuItemClass}
                      >
                        <Plus className="size-4 shrink-0 text-primary" aria-hidden="true" />
                        Nueva inversión
                      </DropdownMenu.Item>
                    )}
                    {canManageInvestors && (
                      <DropdownMenu.Item
                        disabled={activeInvestments.length === 0}
                        onSelect={() => {
                          const target = primaryPayableInvestment ?? activeInvestments[0];
                          if (target) openAddCapitalModal(target);
                        }}
                        className={menuItemClass}
                      >
                        <ArrowDownToLine
                          className="size-4 shrink-0 text-text-muted"
                          aria-hidden="true"
                        />
                        Sumar capital
                      </DropdownMenu.Item>
                    )}
                    {canManageInvestors && (
                      <DropdownMenu.Item
                        disabled={activeInvestments.length === 0}
                        onSelect={() => {
                          const target = primaryPayableInvestment ?? activeInvestments[0];
                          if (!target) return;
                          if (activeInvestments.length > 1) {
                            setSchedulePickerOpen(true);
                          } else {
                            setScheduleModalInvestment(target);
                          }
                        }}
                        className={menuItemClass}
                      >
                        <CalendarClock
                          className="size-4 shrink-0 text-text-muted"
                          aria-hidden="true"
                        />
                        Programar retiro
                      </DropdownMenu.Item>
                    )}
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            )}
          </div>
        </div>
        <div className="relative z-10 mt-6 grid grid-cols-2 gap-3 border-t border-white/15 pt-5 md:grid-cols-4">
          {[
            { label: 'Capital activo', value: capital },
            { label: 'Le pagamos al mes', value: monthlyReturn },
            { label: 'Le debemos', value: pendingTotal },
            { label: 'Ha recibido en intereses', value: gainsPaid ?? 0 },
          ].map((metric) => (
            <div
              key={metric.label}
              className="min-w-0 rounded-2xl border border-white/15 bg-white/10 px-4 py-3.5 backdrop-blur-xs"
            >
              <p className="text-xs font-medium text-white/75">{metric.label}</p>
              <ScaledMoney
                value={metric.value}
                decimals={0}
                className="mt-1.5 block text-[26px] font-extrabold leading-none tracking-tight text-white"
                prefixClassName="text-white/65"
              />
            </div>
          ))}
        </div>
      </header>

      {loadError && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-panel bg-card p-4 text-xs text-state-danger shadow-card"
        >
          <p>
            No se pudo actualizar el estado de cuenta. Los datos visibles pueden estar
            desactualizados.
          </p>
          <button
            type="button"
            onClick={refreshInvestorData}
            className="rounded-full px-3 py-2 font-bold hover:bg-surface-subtle"
          >
            Reintentar
          </button>
        </div>
      )}
      <div className="mt-6 grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <section aria-labelledby="investments-heading">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2
                id="investments-heading"
                className="text-[15px] font-extrabold tracking-tight text-text-primary"
              >
                Inversiones{' '}
                <span className="ml-1 font-semibold text-text-muted tabular-nums">
                  {investments.length}
                </span>
              </h2>
            </div>
            <div className="mt-4 space-y-4">
              {investments.length === 0 && (
                <div className="rounded-panel bg-card p-10 text-center shadow-card">
                  <p className="text-sm text-text-muted">
                    Este inversionista todavía no tiene inversiones.
                  </p>
                  {canManageInvestors && (
                    <button
                      type="button"
                      onClick={() => setNewInvestmentOpen(true)}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary-soft"
                    >
                      <Plus className="size-3.5" /> Nueva inversión
                    </button>
                  )}
                </div>
              )}
              {investments.map((investment) => {
                const detail = detailsById[investment.id];
                const invCut = getNextInvestorCut([investment]);
                const cutDate = investment.startDate ?? investment.createdAt;
                const cutDay = cutDate ? new Date(cutDate).getUTCDate() : null;
                const slots = buildInvestmentMonthStrip(investment, detail?.payments ?? []);
                return (
                  <article
                    key={investment.id}
                    className="rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/inversiones/${investment.id}`}
                            className="font-mono text-sm font-extrabold text-text-primary transition hover:text-primary"
                          >
                            #{formatInvestmentCode(investment.code)}
                          </Link>
                          {(() => {
                            const months = investment.pendingMonths ?? 0;
                            if (investment.status === 'CLOSED') {
                              return (
                                <span className="rounded-full bg-state-neutral-bg px-2.5 py-0.5 text-xs font-bold text-state-neutral tabular-nums">
                                  Retirada
                                </span>
                              );
                            }
                            if (months > 0 || investment.paymentStatus === 'OVERDUE' || investment.paymentStatus === 'PENDING') {
                              const statusKey = investment.paymentStatus === 'OVERDUE' ? 'OVERDUE' : 'PENDING';
                              const visual = investmentPaymentStatusVisuals[statusKey];
                              const countLabel = months > 0 ? ` · ${months} ${months === 1 ? 'mes' : 'meses'}` : '';
                              return (
                                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${visual.className}`}>
                                  {visual.label}{countLabel}
                                </span>
                              );
                            }
                            return (
                              <span className="rounded-full bg-state-success-bg px-2.5 py-0.5 text-xs font-bold text-state-success tabular-nums">
                                Al día
                              </span>
                            );
                          })()}
                        </div>
                        <p className="mt-1 text-xs text-text-muted tabular-nums">
                          Desde {fmtShortDate(cutDate)} · {investment.rate}% mensual
                          {cutDay ? ` · corte el día ${cutDay}` : ''}
                        </p>
                      </div>
                      <DropdownMenu.Root>
                        <DropdownMenu.Trigger asChild>
                          <button
                            type="button"
                            aria-label={`Acciones de inversión #${formatInvestmentCode(investment.code)}`}
                            className="flex size-8 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-surface-subtle hover:text-text-primary"
                          >
                            <MoreHorizontal className="size-4" />
                          </button>
                        </DropdownMenu.Trigger>
                        <DropdownMenu.Portal>
                          <DropdownMenu.Content
                            align="end"
                            sideOffset={6}
                            onCloseAutoFocus={(event) => {
                              if (capitalModalInvestment) event.preventDefault();
                            }}
                            className="z-50 min-w-48 rounded-[20px] border border-border-soft bg-card p-1.5 shadow-modal"
                          >
                            <DropdownMenu.Item asChild>
                              <Link
                                href={`/inversiones/${investment.id}`}
                                className={menuItemClass}
                              >
                                Abrir inversión
                              </Link>
                            </DropdownMenu.Item>
                            {canPayInterest && investment.status === 'ACTIVE' && (
                              <DropdownMenu.Item asChild>
                                <Link
                                  href={`/inversionistas/${investorId}/pagar?investmentId=${investment.id}`}
                                  className={menuItemClass}
                                >
                                  Pagar intereses
                                </Link>
                              </DropdownMenu.Item>
                            )}
                            {canManageInvestors && (
                              <>
                                <DropdownMenu.Item
                                  disabled={investment.status !== 'ACTIVE'}
                                  onSelect={() => openAddCapitalModal(investment)}
                                  className={menuItemClass}
                                >
                                  Sumar capital
                                </DropdownMenu.Item>
                                <DropdownMenu.Item
                                  disabled={investment.status !== 'ACTIVE'}
                                  onSelect={() => setScheduleModalInvestment(investment)}
                                  className={menuItemClass}
                                >
                                  {investment.scheduledWithdrawalDate
                                    ? 'Editar retiro programado'
                                    : 'Programar retiro'}
                                </DropdownMenu.Item>
                              </>
                            )}
                            {canExportReports && (
                              <DropdownMenu.Item onSelect={exportStatement} className={menuItemClass}>
                                Exportar estado (CSV)
                              </DropdownMenu.Item>
                            )}
                          </DropdownMenu.Content>
                        </DropdownMenu.Portal>
                      </DropdownMenu.Root>
                    </div>
                    <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
                      <div className="min-w-0">
                        <p className="text-xs text-text-muted">Capital</p>
                        <ScaledMoney
                          value={investment.capital}
                          decimals={0}
                          className="mt-1 block text-[17px] font-extrabold tracking-tight text-text-primary"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-text-muted">Rendimiento/mes</p>
                        <ScaledMoney
                          value={investment.monthlyPayment}
                          decimals={0}
                          className="mt-1 block text-[17px] font-extrabold tracking-tight text-text-primary"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-text-muted">Le debemos</p>
                        <ScaledMoney
                          value={investment.pendingAmount ?? 0}
                          decimals={0}
                          className={`mt-1 block text-[17px] font-extrabold tracking-tight ${(investment.pendingAmount ?? 0) > 0 ? 'text-state-danger' : 'text-text-primary'}`}
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-text-muted">Pagado a la fecha</p>
                        <ScaledMoney
                          value={investment.totalPaid ?? 0}
                          decimals={0}
                          className="mt-1 block text-[17px] font-extrabold tracking-tight text-state-success"
                        />
                      </div>
                    </div>
                    {!detail ? (
                      <div className="mt-5" role={detailsError ? 'alert' : 'status'}>
                        {detailsError ? (
                          <p className="text-xs text-state-danger">
                            No se pudo cargar el calendario de pagos.
                          </p>
                        ) : (
                          <div
                            aria-label="Cargando calendario de pagos"
                            className="grid grid-cols-6 gap-1.5 sm:grid-cols-12"
                          >
                            {Array.from({ length: 12 }, (_, index) => (
                              <SkeletonBone
                                key={index}
                                className="h-12 rounded-xl"
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <>
                        <div
                          aria-label={`Calendario de pagos de inversión #${formatInvestmentCode(investment.code)}`}
                          className="mt-5 grid grid-cols-6 gap-1.5 sm:grid-cols-12"
                        >
                          {slots.map((slot) => (
                            <div
                              key={slot.key}
                              className="flex flex-col items-center gap-1"
                              aria-label={`${slot.label} ${slot.year}: ${{ paid: 'Pagado', pending: 'Pendiente', upcoming: 'Próximo corte', inactive: 'Inactivo' }[slot.status]}`}
                            >
                              <div
                                className={`flex h-9 w-full items-center justify-center rounded-xl text-xs font-bold ${monthSlotClasses[slot.status]}`}
                              >
                                {slot.status === 'paid' ? (
                                  <Check aria-hidden="true" className="size-3.5 stroke-[3]" />
                                ) : slot.status === 'pending' ? (
                                  <span aria-hidden="true">!</span>
                                ) : null}
                              </div>
                              <span
                                className={`text-xs font-semibold leading-tight ${slot.status === 'upcoming' ? 'text-text-primary' : 'text-text-muted'}`}
                              >
                                {slot.label}
                              </span>
                              {slot.yearLabel && (
                                <span className="block text-center text-xs leading-none text-text-muted tabular-nums">
                                  {slot.yearLabel}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-4 text-xs font-medium text-text-muted">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="size-2.5 rounded-full bg-action-primary" /> Pagado
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="size-2.5 rounded-full bg-rose-500" /> Pendiente
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="size-2.5 rounded-[4px] border border-dashed border-amber-400 bg-amber-400/15" />{' '}
                            Próximo corte
                          </span>
                        </div>
                      </>
                    )}
                      {investment.status === 'ACTIVE' &&
                        investment.scheduledWithdrawalDate &&
                        (() => {
                          const scheduledMeta = getScheduledWithdrawalTiming(
                            investment.scheduledWithdrawalDate,
                          );
                          if (!scheduledMeta) return null;
                          const scheduledAmt = Number(
                            investment.scheduledWithdrawalAmount ?? investment.capital,
                          );
                          const urgent =
                            scheduledMeta.urgency === 'overdue' ||
                            scheduledMeta.urgency === 'today';
                          return (
                            <div
                              className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
                                urgent
                                  ? 'border-state-danger/30 bg-state-danger-bg/60'
                                  : 'border-amber-400/35 bg-amber-400/12'
                              }`}
                            >
                              <div className="flex min-w-0 items-start gap-2.5">
                                <CalendarClock
                                  className={`mt-0.5 size-4 shrink-0 ${
                                    urgent
                                      ? 'text-state-danger'
                                      : 'text-amber-700 dark:text-amber-300'
                                  }`}
                                  aria-hidden="true"
                                />
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-bold text-text-primary">
                                      Retiro programado:{' '}
                                      <ScaledMoney
                                        value={scheduledAmt}
                                        decimals={0}
                                        className="inline font-extrabold"
                                      />
                                    </span>
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                                        urgent
                                          ? 'bg-state-danger text-text-inverse'
                                          : 'bg-amber-400/25 text-amber-950 dark:text-amber-200'
                                      }`}
                                    >
                                      {scheduledMeta.shortDateLabel} ·{' '}
                                      {scheduledMeta.countdownLabel}
                                    </span>
                                  </div>
                                  {investment.scheduledWithdrawalNotes && (
                                    <p className="mt-1 text-xs text-text-secondary">
                                      {investment.scheduledWithdrawalNotes}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setScheduleModalInvestment(investment)}
                                  className="inline-flex h-8 items-center rounded-full border border-border-soft bg-card px-3 text-xs font-semibold text-text-primary transition hover:bg-surface-subtle"
                                >
                                  Editar aviso
                                </button>
                                {canPayInterest && (
                                  <Link
                                    href={`/inversionistas/${investorId}/pagar?investmentId=${investment.id}&mode=withdrawal`}
                                    className="inline-flex h-8 items-center rounded-full bg-action-primary px-3.5 text-xs font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover"
                                  >
                                    Entregar retiro
                                  </Link>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border-soft pt-4">
                      {invCut ? (
                        <p className="text-xs text-text-muted">
                          Próximo corte{' '}
                          <strong className="font-bold text-text-primary">
                            {invCut.shortDateLabel}
                          </strong>{' '}
                          · {invCut.countdownLabel}
                        </p>
                      ) : (
                        <p className="text-xs text-text-muted">Sin corte programado</p>
                      )}
                      {investment.status === 'ACTIVE' && (canManageInvestors || canPayInterest) && (
                        <div className="flex flex-wrap items-center gap-2">
                          {canManageInvestors && (
                            <>
                              <button
                                type="button"
                                onClick={() => setScheduleModalInvestment(investment)}
                                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-card px-3.5 text-xs font-semibold text-text-primary transition hover:bg-surface-subtle"
                              >
                                <CalendarClock className="size-3.5 text-amber-600 dark:text-amber-300" />
                                {investment.scheduledWithdrawalDate
                                  ? 'Editar retiro'
                                  : 'Programar retiro'}
                              </button>
                              <button
                                type="button"
                                onClick={() => openAddCapitalModal(investment)}
                                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-card px-3.5 text-xs font-semibold text-text-primary transition hover:bg-surface-subtle"
                              >
                                <ArrowDownToLine className="size-3.5 text-text-muted" /> Sumar capital
                              </button>
                            </>
                          )}
                          {canPayInterest && (
                            <Link
                              href={`/inversionistas/${investorId}/pagar?investmentId=${investment.id}`}
                              className="inline-flex h-9 items-center rounded-full bg-primary-soft px-4 text-xs font-bold text-primary transition hover:bg-action-primary-hover hover:text-action-foreground tabular-nums"
                            >
                              {(investment.pendingMonths ?? 0) > 0
                                ? `Pagar ${investment.pendingMonths} ${investment.pendingMonths === 1 ? 'mes' : 'meses'}`
                                : 'Pagar interés'}
                            </Link>
                          )}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <section
            aria-labelledby="history-heading"
            className="overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
              <div>
                <h2
                  id="history-heading"
                  className="text-[15px] font-bold tracking-tight text-text-primary"
                >
                  Historial y comprobantes
                </h2>
                <p className="mt-0.5 text-xs text-text-muted tabular-nums">
                  {loadingDetails && !history.length
                    ? 'Cargando movimientos...'
                    : detailsError && !history.length
                      ? 'Historial no disponible'
                      : `${filteredHistory.length} ${filteredHistory.length === 1 ? 'movimiento' : 'movimientos'}`}
                </p>
              </div>
              <div
                role="group"
                aria-label="Filtrar historial"
                className="inline-flex items-center gap-0.5 rounded-full bg-surface-subtle p-1 text-xs font-semibold"
              >
                {(
                  [
                    { value: 'all', label: 'Todo' },
                    { value: 'interest', label: 'Intereses' },
                    { value: 'capital', label: 'Capital' },
                  ] as const
                ).map((filter) => (
                  <button
                    key={filter.value}
                    type="button"
                    aria-pressed={historyFilter === filter.value}
                    onClick={() => {
                      setHistoryFilter(filter.value);
                      setShowAllHistory(false);
                    }}
                    className={`h-7 rounded-full px-3 ${historyFilter === filter.value ? 'bg-card text-text-primary shadow-soft' : 'text-text-secondary hover:text-text-primary'}`}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>
            </div>
            {detailsError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 border-t border-border-soft px-6 py-3 text-xs text-state-danger"
              >
                <span>No se pudo actualizar el historial y el calendario de pagos.</span>
                <button
                  type="button"
                  onClick={() => {
                    revalidateClientCacheKey(`investor-investment-details:${investorId}`);
                    setDetailsAttempt((attempt) => attempt + 1);
                  }}
                  className="rounded-full px-3 py-2 font-bold hover:bg-surface-subtle"
                >
                  Reintentar
                </button>
              </div>
            )}
            <ul className="divide-y divide-border-soft border-t border-border-soft">
              {loadingDetails && !history.length ? (
                Array.from({ length: 3 }, (_, index) => (
                  <li
                    key={index}
                    className="flex items-center gap-3.5 px-6 py-3.5"
                    aria-label="Cargando movimiento"
                  >
                    <SkeletonBone className="size-9 shrink-0" />
                    <div className="flex-1 space-y-2">
                      <SkeletonBone className="h-3.5 w-3/4" />
                      <SkeletonBone className="h-3 w-1/2" />
                    </div>
                  </li>
                ))
              ) : !filteredHistory.length ? (
                <li className="px-6 py-8 text-center text-xs text-text-muted">
                  {detailsError
                    ? 'Reintenta para consultar los movimientos.'
                    : 'Sin movimientos registrados todavía.'}
                </li>
              ) : (
                visibleHistory.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center gap-3.5 px-6 py-3.5 transition hover:bg-surface-subtle/50"
                  >
                    <div
                      className={`flex size-9 shrink-0 items-center justify-center rounded-full text-action-foreground shadow-md ${entry.direction === 'in' ? 'bg-action-primary shadow-emerald-500/25' : 'bg-rose-500 shadow-rose-500/25'}`}
                    >
                      {entry.direction === 'in' ? (
                        <ArrowDownLeft className="size-4" />
                      ) : (
                        <ArrowUpRight className="size-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-bold text-text-primary">
                        {entry.title}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-text-muted">
                        <span className="font-mono font-semibold">#{formatInvestmentCode(entry.investmentCode)}</span> ·{' '}
                        {fmtShortDate(entry.date)} · {entry.methodLabel}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span
                        className={`text-[13px] font-bold tabular-nums ${entry.direction === 'in' ? 'text-state-success' : 'text-state-danger'}`}
                      >
                        {entry.direction === 'in' ? '+' : '−'}{' '}
                        <ScaledMoney value={entry.amount} decimals={0} />
                      </span>
                      {(entry.payment ||
                        (entry.movement?.type === 'CAPITAL_ADDITION' &&
                          entry.investmentDetail)) && (
                        <button
                          type="button"
                          aria-label={`Ver comprobante de ${entry.title}`}
                          onClick={() => openHistoryReceipt(entry)}
                          className="flex size-8 items-center justify-center rounded-full text-text-muted transition hover:bg-surface-subtle hover:text-text-primary"
                        >
                          <ReceiptText className="size-4" />
                        </button>
                      )}
                    </div>
                  </li>
                ))
              )}
            </ul>
            {!showAllHistory && filteredHistory.length > 7 && (
              <div className="border-t border-border-soft py-3 text-center">
                <button
                  type="button"
                  onClick={() => setShowAllHistory(true)}
                  className="text-xs font-bold text-text-secondary hover:text-primary tabular-nums"
                >
                  Ver {filteredHistory.length - 7} más
                </button>
              </div>
            )}
          </section>
        </div>

        <aside
          aria-label="Información del inversionista"
          className="min-w-0 space-y-5 xl:sticky xl:top-[84px]"
        >
          <section
            aria-label="Próximo corte"
            className="flex items-center gap-4 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
          >
            <div className="flex size-14 shrink-0 flex-col items-center justify-center rounded-full bg-primary-soft text-primary">
              {nextCut ? (
                <>
                  <span className="text-xl font-extrabold leading-none tabular-nums">
                    {nextCut.day}
                  </span>
                  <span className="mt-0.5 text-xs font-bold uppercase tracking-wide">
                    {nextCut.monthYearShort}
                  </span>
                </>
              ) : (
                <Calendar className="size-5" />
              )}
            </div>
            <div className="min-w-0">
              {nextCut ? (
                <>
                  <p className="text-xs text-text-muted">
                    Próximo corte · {nextCut.countdownLabel}
                  </p>
                  <ScaledMoney
                    value={nextCut.amount}
                    decimals={0}
                    className="mt-0.5 block text-lg font-extrabold text-text-primary"
                  />
                  <p className="mt-0.5 truncate text-xs text-text-muted">
                    <span className="font-mono font-semibold">#{formatInvestmentCode(nextCut.code)}</span> · interés de{' '}
                    {nextCut.periodLabel}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-xs font-semibold text-text-primary">Sin corte próximo</p>
                  <p className="mt-0.5 text-xs text-text-muted">
                    Todas las inversiones están al día o cerradas.
                  </p>
                </>
              )}
            </div>
          </section>

          <section className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
            <h3 className="text-[15px] font-bold tracking-tight text-text-primary">
              Datos de pago
            </h3>
            <dl className="mt-4 space-y-3.5 text-xs">
              {[
                {
                  Icon: Landmark,
                  label: 'Cuenta destino',
                  value: data.bank?.trim() || 'Sin cuenta registrada',
                },
                { Icon: CreditCard, label: 'Método preferido', value: preferredMethod },
                { Icon: Calendar, label: 'Días de corte', value: cutDaysLabel },
              ].map(({ Icon, label, value }) => (
                <div key={label} className="flex items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary">
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <dt className="text-text-muted">{label}</dt>
                    <dd className="mt-0.5 break-words font-semibold text-text-primary tabular-nums">
                      {value}
                    </dd>
                  </div>
                </div>
              ))}
            </dl>
          </section>

          <section className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
            <p className="text-xs font-semibold text-text-muted">
              Rentabilidad para el inversionista
            </p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tracking-tight text-violet-600 tabular-nums dark:text-violet-400">
                {(rate * 12).toFixed(1)}%
              </span>
              <span className="text-xs text-text-muted">anual · interés simple</span>
            </div>
            {rateInvestments.length ? (
              <div className="mt-4 space-y-2.5">
                {rateInvestments.map((inv) => (
                  <div key={inv.id} className="flex items-center gap-3 text-xs">
                    <span className="w-16 shrink-0 truncate font-mono font-bold text-text-primary">
                      #{formatInvestmentCode(inv.code)}
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-subtle">
                      <div
                        className="h-full rounded-full bg-violet-500"
                        style={{
                          width: `${Math.max(12, Math.round((Number(inv.rate) / maxRate) * 100))}%`,
                        }}
                      />
                    </div>
                    <span className="w-10 shrink-0 text-right font-bold text-text-primary tabular-nums">
                      {inv.rate}%
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-xs text-text-muted">Sin inversiones registradas.</p>
            )}
          </section>

          <section className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[15px] font-bold tracking-tight text-text-primary">
                Notas y documentos
              </h3>
              <button
                type="button"
                aria-label={editingNote ? 'Cerrar editor de notas' : 'Editar notas'}
                disabled={savingNote}
                onClick={() => {
                  setNoteDraft(data.notes ?? '');
                  setNoteError(null);
                  setEditingNote(!editingNote);
                }}
                className="flex size-8 items-center justify-center rounded-full text-text-muted hover:bg-surface-subtle hover:text-text-primary"
              >
                <Plus className="size-4" />
              </button>
            </div>
            <div className="mt-3.5 space-y-3">
              {editingNote ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void saveNote();
                  }}
                >
                  <label htmlFor="investor-note" className="sr-only">
                    Nota del inversionista
                  </label>
                  <textarea
                    id="investor-note"
                    value={noteDraft}
                    onChange={(event) => setNoteDraft(event.target.value)}
                    disabled={savingNote}
                    rows={4}
                    className={inputClass}
                  />
                  {noteError && (
                    <p role="alert" className="mt-2 text-xs text-state-danger">
                      {noteError}
                    </p>
                  )}
                  <div className="mt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={savingNote}
                      onClick={() => setEditingNote(false)}
                      className="h-8 rounded-full border border-border-soft px-3 text-xs font-semibold"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={savingNote}
                      className="h-8 rounded-full bg-action-primary px-3 text-xs font-bold text-action-foreground disabled:opacity-50"
                    >
                      {savingNote ? 'Guardando...' : 'Guardar'}
                    </button>
                  </div>
                </form>
              ) : data.notes?.trim() ? (
                <button
                  type="button"
                  aria-label="Editar nota del inversionista"
                  onClick={() => {
                    setNoteDraft(data.notes ?? '');
                    setNoteError(null);
                    setEditingNote(true);
                  }}
                  className="flex w-full items-start gap-2.5 rounded-2xl bg-amber-400/12 p-3.5 text-left text-xs leading-relaxed text-amber-950 dark:text-amber-200"
                >
                  <FileText className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-300" />
                  <span className="min-w-0 whitespace-pre-wrap break-words">{data.notes}</span>
                </button>
              ) : (
                <p className="text-xs text-text-muted">Sin notas registradas.</p>
              )}
              {documentLoadError && (
                <div role="alert" className="text-xs text-state-danger">
                  <p>No se pudieron cargar los documentos.</p>
                  <button
                    type="button"
                    className="mt-1 rounded-full px-2 py-1 font-bold hover:bg-surface-subtle"
                    onClick={() => {
                      revalidateClientCacheKey(`investor-docs:${investorId}`);
                      setDocumentAttempt((attempt) => attempt + 1);
                    }}
                  >
                    Reintentar
                  </button>
                </div>
              )}
              {!documentsLoaded && !documentLoadError && (
                <div
                  role="status"
                  aria-label="Cargando documentos"
                  aria-busy="true"
                  className="flex items-center gap-3 py-3"
                >
                  <SkeletonBone className="size-9 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <SkeletonBone className="h-3.5 w-3/4" />
                    <SkeletonBone className="h-3 w-1/2" />
                  </div>
                </div>
              )}
              {documentsLoaded && !documents.length && !documentLoadError && (
                <p className="text-xs text-text-muted">Sin documentos registrados.</p>
              )}
              <div className="space-y-2">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center gap-1 rounded-2xl bg-surface-subtle/70 p-1.5 transition hover:bg-surface-subtle"
                  >
                    <button
                      type="button"
                      aria-label={`Abrir ${doc.name}`}
                      onClick={() => {
                        setDocumentError(null);
                        void viewDocument(doc.id, true).catch(() =>
                          setDocumentError(
                            'No se pudo abrir el documento. Intenta de nuevo.',
                          ),
                        );
                      }}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-1.5 text-left"
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-rose-500/12 text-state-danger">
                        <FileText className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-text-primary">
                        {doc.name}
                      </span>
                      <span className="shrink-0 text-xs font-semibold uppercase text-text-muted">
                        {doc.mimeType === 'application/pdf' || /\.pdf$/i.test(doc.name)
                          ? 'PDF'
                          : doc.mimeType?.startsWith('image/') ||
                              /\.(jpe?g|png|webp|heic)$/i.test(doc.name)
                            ? 'IMG'
                            : 'DOC'}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Descargar ${doc.name}`}
                      title="Descargar"
                      onClick={() => {
                        setDocumentError(null);
                        void downloadDocument(doc.id, doc.name).catch(() =>
                          setDocumentError(
                            'No se pudo descargar el documento. Intenta de nuevo.',
                          ),
                        );
                      }}
                      className="flex size-8 shrink-0 items-center justify-center rounded-full text-text-muted transition hover:bg-card hover:text-text-primary"
                    >
                      <Download className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
              {documentError && (
                <p role="alert" className="text-xs text-state-danger">
                  {documentError}
                </p>
              )}
              {canUploadDocs && (
                <div className="grid grid-cols-2 gap-2">
                  <label
                    className={`relative flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-border-strong-ui px-2 py-2.5 text-xs font-semibold text-text-secondary transition hover:border-primary hover:bg-primary-soft/40 hover:text-primary focus-within:outline-2 focus-within:outline-primary ${uploading ? 'opacity-50' : ''}`}
                  >
                    <Upload className="size-3.5 shrink-0" aria-hidden="true" />
                    {uploading ? 'Subiendo...' : 'Subir archivo'}
                    <input
                      type="file"
                      aria-label="Subir archivo"
                      disabled={uploading}
                      onChange={handleUpload}
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setQrCaptureOpen(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-border-strong-ui px-2 py-2.5 text-xs font-semibold text-text-secondary transition hover:border-primary hover:bg-primary-soft/40 hover:text-primary"
                  >
                    <QrCode className="size-3.5 shrink-0" aria-hidden="true" />
                    Subir con QR
                  </button>
                </div>
              )}
            </div>
          </section>
        </aside>
      </div>

      {qrCaptureOpen && (
        <InvestorDocumentQrModal
          investorId={investorId}
          initialDocumentIds={documents.map((doc) => doc.id)}
          onClose={() => setQrCaptureOpen(false)}
          onDocumentsUpdated={handleQrDocuments}
        />
      )}
      <Dialog.Root open={schedulePickerOpen} onOpenChange={setSchedulePickerOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/40 backdrop-blur-xs" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%_-_2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-[20px] border border-border-soft bg-card p-6 text-text-primary shadow-modal">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Dialog.Title className="text-lg font-extrabold tracking-tight">
                  Programar retiro
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-xs text-text-muted">
                  Selecciona la inversión activa para programar o editar su retiro.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Cerrar selección de inversión"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full text-text-muted transition hover:bg-surface-subtle hover:text-text-primary"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>
            <div className="mt-5 space-y-2">
              {activeInvestments.map((investment) => (
                <button
                  key={investment.id}
                  type="button"
                  onClick={() => {
                    setSchedulePickerOpen(false);
                    setScheduleModalInvestment(investment);
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl bg-surface-subtle/70 px-4 py-3 text-left transition hover:bg-surface-subtle"
                >
                  <span className="min-w-0">
                    <span className="block font-mono text-xs font-bold text-text-primary">
                      #{formatInvestmentCode(investment.code)}
                    </span>
                    <span className="mt-0.5 block text-xs text-text-muted tabular-nums">
                      Capital {formatDop(Number(investment.capital), { decimals: 0 })} ·{' '}
                      {investment.rate}% mensual
                    </span>
                  </span>
                  <span className="shrink-0 text-xs font-semibold text-primary">
                    {investment.scheduledWithdrawalDate ? 'Editar retiro' : 'Programar'}
                  </span>
                </button>
              ))}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <QuickNewInvestmentModal
        open={newInvestmentOpen}
        investor={data}
        onOpenChange={setNewInvestmentOpen}
        onCreated={(created, { openReceipt }) => {
          refreshInvestorData();
          if (openReceipt) setNewInvestmentReceipt(created);
        }}
      />
      {newInvestmentReceipt && (
        <InvestmentReceiptModal
          investment={newInvestmentReceipt}
          investor={data}
          onClose={() => setNewInvestmentReceipt(null)}
        />
      )}
      <ScheduleWithdrawalModal
        investment={scheduleModalInvestment}
        investorName={data.name}
        onClose={() => setScheduleModalInvestment(null)}
        onSaved={refreshInvestorData}
      />
      {paymentReceipt?.payment && (
        <PaymentReceiptModal
          payment={paymentReceipt.payment}
          investor={data}
          investment={
            paymentReceipt.investmentDetail ??
            investments.find((investment) => investment.id === paymentReceipt.investmentId)
          }
          onClose={() => setPaymentReceipt(null)}
        />
      )}
      {capitalReceipt && (
        <CapitalAdditionReceiptModal
          {...capitalReceipt}
          investor={data}
          onClose={() => setCapitalReceipt(null)}
        />
      )}

      <Dialog.Root
        open={!!capitalModalInvestment}
        onOpenChange={(open) => {
          if (!open && !capitalBusy.current) setCapitalModalInvestment(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/40 backdrop-blur-xs" />
          <Dialog.Content
            onEscapeKeyDown={(event) => {
              if (capitalBusy.current) event.preventDefault();
            }}
            onPointerDownOutside={(event) => {
              if (capitalBusy.current) event.preventDefault();
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (!capitalReceipt) capitalOpener.current?.focus();
            }}
            className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%_-_2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[20px] border border-border-soft bg-card p-6 text-text-primary shadow-modal"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <Dialog.Title className="text-lg font-extrabold">Sumar capital</Dialog.Title>
                <Dialog.Description className="mt-1 text-xs text-text-muted">
                  Registra un aporte a la inversión #{formatInvestmentCode(capitalModalInvestment?.code)}.
                </Dialog.Description>
              </div>
              <Dialog.Close
                disabled={savingCapital}
                aria-label="Cerrar suma de capital"
                className="flex size-8 items-center justify-center rounded-full text-text-muted hover:bg-surface-subtle disabled:opacity-50"
              >
                <X className="size-4" />
              </Dialog.Close>
            </div>
            <form onSubmit={handleAddCapital} className="mt-5 space-y-4">
              {activeInvestments.length > 1 && (
                <label className="block text-xs font-semibold">
                  Inversión destino
                  <select
                    value={capitalModalInvestment?.id ?? ''}
                    disabled={savingCapital}
                    onChange={(event) => {
                      const selected = activeInvestments.find(
                        (investment) => investment.id === event.target.value,
                      );
                      if (selected) setCapitalModalInvestment(selected);
                    }}
                    className={inputClass}
                  >
                    {activeInvestments.map((investment) => (
                      <option key={investment.id} value={investment.id}>
                        #{formatInvestmentCode(investment.code)} ·{' '}
                        {formatDop(Number(investment.capital), { decimals: 0 })} ·{' '}
                        {investment.rate}% mensual
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block text-xs font-semibold">
                Monto (RD$)
                <input
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  required
                  value={capitalAmount}
                  disabled={savingCapital}
                  onChange={(event) => setCapitalAmount(event.target.value)}
                  className={`${inputClass} tabular-nums`}
                />
              </label>
              <label className="block text-xs font-semibold">
                Fecha del movimiento
                <input
                  type="date"
                  required
                  value={movementDate}
                  disabled={savingCapital}
                  onChange={(event) => setMovementDate(event.target.value)}
                  className={`${inputClass} tabular-nums`}
                />
              </label>
              <label className="block text-xs font-semibold">
                Notas (opcional)
                <textarea
                  rows={3}
                  value={capitalNotes}
                  disabled={savingCapital}
                  onChange={(event) => setCapitalNotes(event.target.value)}
                  className={inputClass}
                />
              </label>
              {capitalError && (
                <p role="alert" className="text-xs text-state-danger">
                  {capitalError}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Dialog.Close
                  disabled={savingCapital}
                  className="h-10 rounded-full border border-border-soft px-4 text-xs font-semibold disabled:opacity-50"
                >
                  Cancelar
                </Dialog.Close>
                <button
                  type="submit"
                  disabled={savingCapital}
                  className="h-10 rounded-full bg-action-primary px-5 text-xs font-bold text-action-foreground transition hover:bg-action-primary-hover disabled:opacity-50"
                >
                  {savingCapital ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
