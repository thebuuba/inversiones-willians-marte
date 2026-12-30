'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { InteractionModal } from '@/components/loans/collection-management-panel';
import { getClientLoanStats } from '@/components/loans/loan-detail.helpers';
import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';
import {
  buttonVariants,
  roundActionClass,
  roundActionTones,
} from '@/components/ui/visual-system';
import { ClientCreditIntelligenceCard } from '@/components/intelligence/client-credit-intelligence-card';
import { deleteClient, getClient } from '@/lib/api/clients';
import {
  invalidateAfterClientMutation,
  invalidateAfterLoanMutation,
} from '@/lib/cache-invalidation';
import { fetchClientCache, readClientCache } from '@/lib/client-cache';
import { invalidateCachePrefix, useCacheRevalidationVersion } from '@/lib/use-client-cache';
import { usePermissions } from '@/lib/use-permissions';
import { formatDop } from '@/lib/currency';
import { cn } from '@/lib/utils';
import {
  buildReminderWhatsApp,
  loadWhatsAppSettings,
  openWhatsAppLink,
} from '@/lib/whatsapp-smart';
import { ClientCardsPanel } from './client-cards-panel';
import { formatClientCedula, formatClientPhone } from './client-detail.helpers';
import { getClientContactLinks } from './client-contact-links';
import { ClientDocumentsTab } from './client-documents-tab';
import { ClientHistoryTab, ClientInfoGrid, ClientNotesBody } from './client-history-notes';
import { ClientLoansTab, isOpen, punctualityScore } from './client-loans-tab';
import { parseClientNotes } from './client-notes';
import { ClientProfileEditPanel } from './client-profile-edit-panel';
import { ClientAccountStatementModal } from './client-statement-modal';
import type { ClientDetail, LoanSummary } from '@inversiones/shared';
import {
  ArrowLeft,
  Ban,
  Briefcase,
  CircleCheck,
  Contact,
  CreditCard,
  FileText,
  FolderOpen,
  Ellipsis,
  Loader2,
  MapPin,
  MessageCircle,
  Pencil,
  PhoneCall,
  Plus,
  ShieldCheck,
  Trash2,
  UserRound,
  Wallet,
  X,
} from 'lucide-react';

const tabs = ['Préstamos', 'Tarjetas', 'Documentos', 'Notas', 'Historial', 'Perfil'] as const;
type ClientTab = (typeof tabs)[number];

interface ActiveLoanReminderSummary {
  loan: LoanSummary;
  amount: number;
  balance: number;
  dueDate?: string | null;
  overdueDays: number;
}

function parseIsoDayUtc(value?: string | null): number | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) return null;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function resolveReminderFromActiveLoans(loans: LoanSummary[]): ActiveLoanReminderSummary | null {
  if (loans.length === 0) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

  const summaries = loans.map((loan): ActiveLoanReminderSummary => {
    const balance = Math.max(0, Number(loan.balance) || 0);
    const unpaid = (loan.schedule ?? [])
      .filter((row) => row.status !== 'PAID' && row.status !== 'CANCELLED')
      .slice()
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    const remainingAmount = (row: NonNullable<LoanSummary['schedule']>[number]) => {
      const rem = Number(row.amount || 0) - Number(row.paidAmount || 0);
      return rem > 0 ? rem : Math.max(0, Number(row.amount || 0));
    };

    const overdueRows = unpaid.filter((row) => {
      if (row.status === 'OVERDUE') return true;
      const dueUtc = parseIsoDayUtc(row.dueDate);
      return dueUtc !== null && dueUtc < todayUtc;
    });

    if (overdueRows.length > 0) {
      const oldest = overdueRows[0];
      const oldestUtc = parseIsoDayUtc(oldest.dueDate);
      const computedDays =
        oldestUtc !== null && todayUtc > oldestUtc
          ? Math.max(1, Math.floor((todayUtc - oldestUtc) / 86_400_000))
          : 1;
      const overdueTotal = overdueRows.reduce((sum, row) => sum + remainingAmount(row), 0);
      return {
        loan,
        amount: overdueTotal > 0 ? overdueTotal : balance,
        balance,
        dueDate: oldest.dueDate,
        overdueDays: computedDays,
      };
    }

    if (unpaid.length > 0) {
      const next = unpaid[0];
      const nextAmt = remainingAmount(next);
      return {
        loan,
        amount: nextAmt > 0 ? nextAmt : balance,
        balance,
        dueDate: next.dueDate,
        overdueDays: 0,
      };
    }

    return {
      loan,
      amount: balance,
      balance,
      dueDate: loan.endDate ?? loan.startDate,
      overdueDays: loan.status === 'OVERDUE' ? 1 : 0,
    };
  });

  summaries.sort((a, b) => {
    if (b.overdueDays !== a.overdueDays) return b.overdueDays - a.overdueDays;
    return (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31');
  });

  return summaries[0] ?? null;
}

function getInitials(firstName: string, lastName: string) {
  return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase() || 'CL';
}

function HeaderIconTooltip({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <span className="group relative inline-flex">
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 -translate-x-1/2 translate-y-1 whitespace-nowrap rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white opacity-0 shadow-md transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100 dark:bg-slate-100 dark:text-slate-900"
      >
        {label}
      </span>
    </span>
  );
}

function StatusBadge({ active }: { active: boolean }) {
  if (active) return null;
  return (
    <span className="inline-flex items-center rounded-full bg-surface-muted-ui px-2.5 py-0.5 text-xs font-semibold text-text-secondary ring-1 ring-inset ring-border-soft">
      Inactivo
    </span>
  );
}

export function ClientDetailPage({ clientId }: { clientId: number }) {
  const router = useRouter();
  const { can } = usePermissions();
  const canEditClient = can('clients.edit');
  const canDeleteClient = can('clients.delete');
  const canCreateLoan = can('loans.create');
  const [activeTab, setActiveTab] = useState<ClientTab>('Préstamos');
  const [editingProfile, setEditingProfile] = useState(false);
  const cachedInitialClient = readClientCache<ClientDetail>(`client:${clientId}`);
  const [clientData, setClientData] = useState<ClientDetail | null>(
    cachedInitialClient?.data ?? null,
  );
  const [loading, setLoading] = useState(!cachedInitialClient);
  const [attempt, setAttempt] = useState(0);
  const cacheVersion = useCacheRevalidationVersion(`client:${clientId}`);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [creditProfileOpen, setCreditProfileOpen] = useState(false);
  const [statementOpen, setStatementOpen] = useState(false);
  const [sendingWa, setSendingWa] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [actionError, setActionError] = useState('');
  const deletingClientRef = useRef(false);
  const [documentCounts, setDocumentCounts] = useState<{
    clientId: number;
    count: number | null;
  } | null>(null);
  const updateDocumentsCount = useCallback(
    (count: number | null) => setDocumentCounts({ clientId, count }),
    [clientId],
  );

  useEffect(() => {
    void loadWhatsAppSettings();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const cached = readClientCache<ClientDetail>(`client:${clientId}`);
    queueMicrotask(() => {
      if (!cancelled) {
        if (cached) {
          setClientData(cached.data);
          setLoading(false);
        } else {
          setLoading(true);
        }
      }
    });
    if (cached && !cached.stale) {
      return () => {
        cancelled = true;
      };
    }
    fetchClientCache(`client:${clientId}`, () => getClient(clientId), 30_000)
      .then((data) => {
        if (!cancelled) setClientData(data);
      })
      .catch(() => {
        if (!cancelled && !cached) setClientData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [clientId, attempt, cacheVersion]);

  const activeClient =
    clientData?.id === clientId
      ? clientData
      : (readClientCache<ClientDetail>(`client:${clientId}`)?.data ?? null);

  if (!activeClient && (loading || (clientData && clientData.id !== clientId))) {
    return (
      <PagePanelSkeleton variant="detail" tone="client" label="Cargando perfil del cliente" />
    );
  }

  if (!activeClient) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center bg-page px-4 text-center font-sans">
        <UserRound className="h-10 w-10 text-text-muted" />
        <p className="mt-3 text-base font-bold text-text-primary">No se pudo cargar el cliente</p>
        <p className="mt-1 text-xs text-text-secondary">
          Es posible que el registro haya sido eliminado o no tengas permisos para verlo.
        </p>
        <button
          type="button"
          className="mt-3 h-9 rounded-full bg-card px-4 text-sm font-bold text-primary shadow-soft"
          onClick={() => {
            setLoading(true);
            setAttempt((value) => value + 1);
          }}
        >
          Reintentar
        </button>
        <Link
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-xs font-semibold text-text-inverse"
          href="/clientes"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a clientes
        </Link>
      </div>
    );
  }

  const fullName = `${activeClient.firstName} ${activeClient.lastName}`.trim();
  const collectibleLoans = activeClient.loans.filter(isOpen);
  const activeLoans = collectibleLoans.length;
  const { totalPaid, totalBalance } = getClientLoanStats(activeClient.loans);
  const totalContract = totalPaid + totalBalance;
  const recoveryPct =
    totalContract > 0
      ? Math.max(0, Math.min(100, Math.round((totalPaid / totalContract) * 100)))
      : 0;
  const paidLoansCount = activeClient.loans.filter((loan) => loan.status === 'PAID').length;
  const clientPunctualityScore = punctualityScore(activeClient.loans);
  const since = new Date(activeClient.createdAt)
    .toLocaleDateString('es-DO', { month: 'short', year: 'numeric' })
    .replace(' de ', ' ');
  const refreshHistory = () => {
    invalidateCachePrefix(`client-history:${clientId}`);
    setHistoryVersion((value) => value + 1);
  };
  const reminderLoanSummary = resolveReminderFromActiveLoans(collectibleLoans);
  const workLabel = [activeClient.workplace?.trim(), activeClient.occupation?.trim()]
    .filter(Boolean)
    .join(' · ');
  const locationLabel = [activeClient.address?.trim(), activeClient.city?.trim()]
    .filter(Boolean)
    .join(', ');
  const { callHref, whatsAppHref } = getClientContactLinks(activeClient.phone);
  const openProfileEditor = () => {
    setActiveTab('Perfil');
    setEditingProfile(true);
  };
  const notesCount = parseClientNotes(activeClient.notes).length;
  const documentsCount = documentCounts?.clientId === activeClient.id ? documentCounts.count : null;
  const hasCreditLimit =
    activeClient.creditLimit != null && Number.isFinite(Number(activeClient.creditLimit));

  const handleSmartWhatsApp = async () => {
    if (!whatsAppHref || sendingWa) return;
    if (!reminderLoanSummary) {
      openWhatsAppLink(whatsAppHref);
      return;
    }
    setSendingWa(true);
    try {
      const reminder = await buildReminderWhatsApp({
        phone: activeClient.phone,
        clientName: fullName,
        loanNumber: reminderLoanSummary.loan.loanNumber,
        amount: reminderLoanSummary.amount,
        balance: reminderLoanSummary.balance,
        dueDate: reminderLoanSummary.dueDate,
        overdueDays: reminderLoanSummary.overdueDays,
      });
      openWhatsAppLink(reminder.url ?? whatsAppHref);
    } catch {
      openWhatsAppLink(whatsAppHref);
    } finally {
      setSendingWa(false);
    }
  };

  const handleDeleteLoan = (loanId: string) => {
    invalidateAfterLoanMutation({ clientId });
    refreshHistory();
    setClientData((current) =>
      current ? { ...current, loans: current.loans.filter((l) => l.id !== loanId) } : current,
    );
  };

  const handleClientPatch = (patch: Partial<ClientDetail>) => {
    setClientData((current) => (current ? { ...current, ...patch } : current));
  };

  const handleDeleteClient = async () => {
    if (deletingClientRef.current) return;
    deletingClientRef.current = true;
    setDeleting(true);
    setActionError('');
    try {
      await deleteClient(clientId);
      invalidateAfterClientMutation(clientId);
      setDeleteConfirmOpen(false);
      router.push('/clientes');
    } catch {
      setDeleting(false);
      setDeleteConfirmOpen(false);
      setActionError('No se pudo eliminar el cliente. Inténtalo de nuevo.');
    } finally {
      deletingClientRef.current = false;
    }
  };

  return (
    <div className="flex min-h-[calc(100dvh-4rem-env(safe-area-inset-top))] w-full flex-col gap-5 bg-page px-4 pb-6 pt-2 font-sans text-text-primary tabular-nums sm:px-6 lg:min-h-[calc(100dvh-76px)] xl:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/clientes"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted transition hover:text-primary"
        >
          <ArrowLeft className="size-3.5" /> Clientes
        </Link>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button type="button" aria-label="Más acciones del cliente" title="Más acciones" className="flex size-9 items-center justify-center rounded-full bg-card text-text-secondary transition hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <Ellipsis className="size-4" aria-hidden="true" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content align="end" sideOffset={8} className="z-50 min-w-52 rounded-2xl border border-border-soft bg-card p-1.5 text-sm font-medium text-text-primary shadow-card">
              <DropdownMenu.Item onSelect={() => setContactOpen(true)} className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 outline-none focus:bg-surface-subtle">
                <PhoneCall className="size-4" /> Registrar gestión
              </DropdownMenu.Item>
              <DropdownMenu.Item disabled={!whatsAppHref || sendingWa} onSelect={() => void handleSmartWhatsApp()} className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 outline-none focus:bg-surface-subtle data-[disabled]:opacity-40">
                <MessageCircle className="size-4" /> {sendingWa ? 'Preparando recordatorio…' : 'Enviar recordatorio de cobro'}
              </DropdownMenu.Item>

            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>

      {actionError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-state-danger/30 bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
        >
          <span>{actionError}</span>
          <button type="button" aria-label="Cerrar error" onClick={() => setActionError('')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      <header aria-label="Resumen del cliente" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-12">
        <div className="rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5 sm:col-span-2 xl:col-span-12">
          <div className="relative h-24 overflow-hidden rounded-t-panel bg-gradient-to-r from-emerald-400 via-teal-400 to-sky-400 sm:h-28">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-10 left-[35%] size-28 rounded-full bg-violet-400/45"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-[15%] top-3 size-28 rounded-full border-[24px] border-white/25"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-10 right-4 size-36 rounded-full bg-amber-300/60"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(45deg,rgba(255,255,255,0.16)_0_2px,transparent_2px_7px)]"
            />
          </div>

          <div className="flex flex-col gap-5 px-5 pt-4 sm:px-7 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
              <div className="relative -mt-16 w-fit shrink-0">
                {activeClient.photo ? (
                  <div
                    aria-label={fullName}
                    className="size-24 rounded-full bg-surface-subtle bg-cover bg-center shadow-md ring-[6px] ring-card sm:size-28"
                    role="img"
                    style={{ backgroundImage: `url(${activeClient.photo})` }}
                  />
                ) : (
                  <div className="flex size-24 items-center justify-center rounded-full bg-action-primary text-3xl font-bold text-action-foreground shadow-md ring-[6px] ring-card sm:size-28 sm:text-4xl">
                    {getInitials(activeClient.firstName, activeClient.lastName)}
                  </div>
                )}
                {activeClient.active ? (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-1 right-1 size-4 rounded-full border-[3px] border-card bg-emerald-500"
                  />
                ) : null}
              </div>

              <div className="min-w-0 pb-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge active={activeClient.active} />
                  {activeClient.blacklisted ? (
                    <span
                      title={
                        activeClient.blacklistReason?.trim()
                          ? `Lista negra: ${activeClient.blacklistReason.trim()}`
                          : 'Cliente bloqueado en lista negra'
                      }
                      className="inline-flex max-w-full items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-semibold text-white"
                    >
                      <Ban className="size-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        Lista negra
                        {activeClient.blacklistReason?.trim()
                          ? ` · ${activeClient.blacklistReason.trim()}`
                          : ''}
                      </span>
                    </span>
                  ) : null}
                  {hasCreditLimit ? (
                    <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 tabular-nums dark:bg-emerald-500/15 dark:text-emerald-300">
                      Límite:{' '}
                      {formatDop(Number(activeClient.creditLimit), {
                        space: true,
                        decimals: Number.isInteger(Number(activeClient.creditLimit)) ? 0 : 2,
                      })}
                    </span>
                  ) : null}
                  <span className="text-xs font-medium text-text-muted">
                    Cliente desde {since}
                  </span>
                </div>

                <h1 className="mt-1.5 text-2xl font-semibold leading-tight tracking-tight text-text-primary text-balance [overflow-wrap:anywhere] sm:text-4xl">
                  {activeClient.firstName}
                  {activeClient.lastName ? (
                    <span className="font-normal text-text-muted"> {activeClient.lastName}</span>
                  ) : null}
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <HeaderIconTooltip label={callHref ? 'Llamar' : 'Sin teléfono disponible'}>
                <a
                  href={callHref ?? undefined}
                  aria-label="Llamar"
                  aria-disabled={!callHref}
                  tabIndex={callHref ? undefined : -1}
                  className={cn(roundActionClass, roundActionTones.call, 'aria-disabled:opacity-40')}
                >
                  <PhoneCall className="size-4" aria-hidden="true" />
                </a>
              </HeaderIconTooltip>
              <HeaderIconTooltip label={whatsAppHref ? 'WhatsApp' : 'Sin teléfono disponible'}>
                <a
                  href={whatsAppHref ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Enviar WhatsApp"
                  aria-disabled={!whatsAppHref}
                  tabIndex={whatsAppHref ? undefined : -1}
                  className={cn(roundActionClass, roundActionTones.message, 'aria-disabled:opacity-40')}
                >
                  <MessageCircle className="size-4" aria-hidden="true" />
                </a>
              </HeaderIconTooltip>
              <HeaderIconTooltip label="Estado de cuenta">
                <button
                  type="button"
                  aria-label="Estado de cuenta"
                  onClick={() => setStatementOpen(true)}
                  className={cn(roundActionClass, roundActionTones.statement)}
                >
                  <FileText className="size-[18px]" aria-hidden="true" />
                </button>
              </HeaderIconTooltip>
              <HeaderIconTooltip label="Perfil crediticio">
                <button
                  type="button"
                  aria-label="Perfil crediticio"
                  onClick={() => setCreditProfileOpen(true)}
                  className={cn(roundActionClass, roundActionTones.credit)}
                >
                  <ShieldCheck className="size-[18px]" aria-hidden="true" />
                </button>
              </HeaderIconTooltip>
              {canEditClient && (
                <HeaderIconTooltip label="Editar perfil">
                  <button
                    type="button"
                    aria-label="Editar perfil"
                    onClick={() => {
                      openProfileEditor();
                    }}
                    className={cn(roundActionClass, roundActionTones.edit)}
                  >
                    <Pencil className="size-4" aria-hidden="true" />
                  </button>
                </HeaderIconTooltip>
              )}
              {canDeleteClient && (
                <HeaderIconTooltip label="Eliminar cliente">
                  <button
                    type="button"
                    aria-label="Eliminar cliente"
                    disabled={deleting}
                    onClick={() => {
                      if (deleting) return;
                      setDeleteConfirmOpen(true);
                    }}
                    className={cn(roundActionClass, roundActionTones.delete, 'disabled:opacity-60')}
                  >
                    <Trash2 className="size-[18px]" aria-hidden="true" />
                  </button>
                </HeaderIconTooltip>
              )}
              {canCreateLoan && (
                <Link
                  href={`/prestamos/nuevo?cliente=${clientId}`}
                  className={cn(
                    'inline-flex h-11 items-center gap-1.5 rounded-full px-5 text-sm font-semibold shadow-md shadow-emerald-500/25',
                    buttonVariants.primary,
                  )}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  Nuevo préstamo
                </Link>
              )}
            </div>
          </div>

          <div className="mx-5 mt-5 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-border-soft py-5 text-sm font-medium text-text-primary sm:mx-7">
            {!activeClient.identification?.trim() && !activeClient.phone?.trim() ? (
              canEditClient ? (
                <button
                  type="button"
                  onClick={() => {
                    openProfileEditor();
                  }}
                  className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                >
                  Completar teléfono o cédula →
                </button>
              ) : null
            ) : (
              <>
                {activeClient.identification?.trim() ? (
                  <span className="inline-flex items-center gap-2.5 text-sm tabular-nums">
                    <span
                      aria-hidden="true"
                      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300"
                    >
                      <Contact className="size-4" />
                    </span>
                    <span>{formatClientCedula(activeClient.identification)}</span>
                  </span>
                ) : null}
                {activeClient.phone?.trim() ? (
                  <a
                    href={callHref ?? undefined}
                    className="inline-flex items-center gap-2.5 text-sm transition hover:text-emerald-600 tabular-nums"
                  >
                    <span
                      aria-hidden="true"
                      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                    >
                      <PhoneCall className="size-4" />
                    </span>
                    <span>{formatClientPhone(activeClient.phone)}</span>
                  </a>
                ) : null}
              </>
            )}
            {workLabel ? (
              <span className="inline-flex min-w-0 items-center gap-2.5 text-sm">
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                >
                  <Briefcase className="size-4" />
                </span>
                <span className="max-w-full truncate sm:max-w-60" title={workLabel}>
                  {workLabel}
                </span>
              </span>
            ) : null}
            {locationLabel ? (
              <span className="inline-flex min-w-0 items-center gap-2.5 text-sm">
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"
                >
                  <MapPin className="size-4" />
                </span>
                <span className="max-w-full truncate sm:max-w-72" title={locationLabel}>
                  {locationLabel}
                </span>
              </span>
            ) : null}
            {(activeClient.cards ?? []).map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => setActiveTab('Tarjetas')}
                className="inline-flex items-center gap-1.5 rounded-full bg-surface-subtle px-2.5 py-1 text-xs font-semibold text-text-secondary transition hover:bg-emerald-100 hover:text-emerald-700"
              >
                <CreditCard className="size-3.5" aria-hidden="true" />
                <span>{card.bank}</span>
                <span className="tabular-nums">•••• {card.last4}</span>
              </button>
            ))}
            {activeClient.payrollDay ? (
              <button
                type="button"
                onClick={() => setActiveTab('Tarjetas')}
                className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800 transition hover:bg-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300"
              >
                {activeClient.payrollDay === '15_30'
                  ? 'Nómina 15 y 30'
                  : `Nómina día ${activeClient.payrollDay}`}
              </button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-panel bg-card p-4 shadow-card dark:ring-1 dark:ring-white/5 sm:col-span-1 sm:p-5 xl:col-span-6">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold text-text-muted">Saldo pendiente</p>
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-text-inverse shadow-action"
            >
              <Wallet className="size-5" aria-hidden="true" />
            </span>
          </div>
          <div className="min-w-0">
            <ScaledMoney
              value={totalBalance}
              decimals={Number.isInteger(totalBalance) ? 0 : 2}
              className="block truncate text-2xl font-extrabold tracking-tight text-text-primary"
              prefixClassName="text-text-muted"
            />
            <p className="mt-1.5 text-xs font-medium text-text-secondary tabular-nums">
              {activeLoans} {activeLoans === 1 ? 'activo' : 'activos'} · {paidLoansCount}{' '}
              {paidLoansCount === 1 ? 'saldado' : 'saldados'}
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3.5 rounded-panel bg-card p-4 shadow-card dark:ring-1 dark:ring-white/5 sm:col-span-1 sm:p-5 xl:col-span-6">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold text-text-muted">Total pagado</p>
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-600 text-white shadow-lg shadow-emerald-600/25"
            >
              <CircleCheck className="size-5" aria-hidden="true" />
            </span>
          </div>
          <div className="min-w-0">
            <ScaledMoney
              value={totalPaid}
              decimals={0}
              className="block truncate text-2xl font-extrabold tracking-tight text-text-primary"
              prefixClassName="text-text-muted"
            />
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                <span className="text-state-success">{recoveryPct}% recuperado</span>
              </div>
              <div
                aria-hidden="true"
                className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted-ui"
              >
                <div
                  className="h-full rounded-full bg-accent-lime transition-all duration-300"
                  style={{ width: `${recoveryPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </header>

      <section id="expediente-cliente" aria-label="Expediente del cliente" className={activeTab === 'Perfil' ? 'flex min-h-[440px] flex-1 flex-col gap-4' : 'flex min-h-[440px] flex-1 flex-col overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5'}>
        <div className={`flex flex-wrap items-center justify-between gap-3 px-6 py-4 ${activeTab === 'Perfil' ? 'rounded-panel bg-card shadow-card' : 'border-b border-border-soft'}`}>
          <div role="group" aria-label="Secciones del cliente" className="inline-flex flex-wrap items-center gap-1 rounded-full bg-surface-subtle/90 p-1">
            {tabs.map((tab) => {
              const count =
                tab === 'Préstamos' ? activeClient.loans.length
                  : tab === 'Tarjetas' ? (activeClient.cards?.length ?? 0)
                    : tab === 'Documentos' ? documentsCount
                      : tab === 'Notas' ? notesCount
                        : null;
              return (
                <button
                  type="button"
                  key={tab}
                  aria-pressed={activeTab === tab}
                  onClick={() => {
                    setActiveTab(tab);
                    if (tab !== 'Perfil') setEditingProfile(false);
                  }}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition ${activeTab === tab ? 'bg-action-primary text-action-foreground shadow-action' : 'text-text-secondary hover:text-text-primary'}`}
                >
                  {tab}
                  {count != null ? (
                    <span className={`rounded-full px-1.5 py-0.5 text-xs tabular-nums ${activeTab === tab ? 'bg-white/20 text-action-foreground' : 'bg-surface-muted-ui text-text-muted'}`}>
                      {count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          {activeTab === 'Tarjetas' ? (
            <span className="text-xs font-medium text-text-muted">Bóveda cifrada · Solo últimos 4 dígitos</span>
          ) : activeTab === 'Perfil' && canEditClient && !editingProfile ? (
            <button
              type="button"
              onClick={openProfileEditor}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border-soft bg-card px-4 text-sm font-semibold text-text-primary transition hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Pencil className="size-4" /> Editar perfil
            </button>
          ) : activeTab === 'Documentos' ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-text-muted">Bóveda digital · QR disponible</span>
              <Link
                href="/documentos"
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-subtle px-3 text-xs font-semibold text-text-primary transition hover:bg-primary-soft hover:text-primary"
              >
                <FolderOpen className="size-3.5" /> Bóveda global
              </Link>
            </div>
          ) : activeTab === 'Notas' ? (
            <span className="text-xs font-medium text-text-muted">Visible solo para el equipo</span>
          ) : null}
        </div>
        {activeTab === 'Préstamos' ? (
          <ClientLoansTab
            clientId={activeClient.id}
            loans={activeClient.loans}
            onDeleteLoan={handleDeleteLoan}
            onError={setActionError}
            clientPunctualityScore={clientPunctualityScore}
            hasCard={(activeClient.cards?.length ?? 0) > 0}
            payrollDay={activeClient.payrollDay ?? null}
            onPaymentRecorded={() => {
              invalidateAfterClientMutation(clientId);
              refreshHistory();
              setAttempt((value) => value + 1);
            }}
          />
        ) : null}
        {activeTab === 'Tarjetas' ? (
          <ClientCardsPanel client={activeClient} onClientChange={handleClientPatch} embedded />
        ) : null}
        {activeTab === 'Documentos' ? (
          <ClientDocumentsTab key={`docs-${activeClient.id}`} clientId={activeClient.id} onCountChange={updateDocumentsCount} />
        ) : null}
        {activeTab === 'Notas' ? (
          <ClientNotesBody
            key={`notes-${activeClient.id}`}
            client={activeClient}
            onNotesChange={(notes) => {
              invalidateAfterClientMutation(clientId);
              refreshHistory();
              setClientData((current) => (current ? { ...current, notes } : current));
            }}
          />
        ) : null}
        {activeTab === 'Historial' ? <ClientHistoryTab key={historyVersion} clientId={activeClient.id} /> : null}
        {activeTab === 'Perfil' ? (
          editingProfile && canEditClient ? (
            <ClientProfileEditPanel
              key={activeClient.id}
              client={activeClient}
              onCancel={() => setEditingProfile(false)}
              onSaved={(updated) => {
                setClientData(updated);
                setEditingProfile(false);
                refreshHistory();
              }}
            />
          ) : (
            <ClientInfoGrid clientData={activeClient} />
          )
        ) : null}
      </section>

      <Dialog.Root open={creditProfileOpen} onOpenChange={setCreditProfileOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[min(94vw,760px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[20px] border border-border-soft bg-page p-4 font-sans text-text-primary shadow-modal outline-none sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-3 px-1">
              <div className="min-w-0">
                <Dialog.Title className="text-base font-bold tracking-tight text-text-primary">
                  Perfil crediticio
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 truncate text-xs text-text-muted">
                  {fullName}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Cerrar perfil crediticio"
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-card text-text-secondary shadow-soft transition hover:bg-primary-soft hover:text-primary"
                >
                  <X className="size-4" />
                </button>
              </Dialog.Close>
            </div>
            {creditProfileOpen ? (
              <ClientCreditIntelligenceCard
                clientId={activeClient.id}
                variant="full"
                defaultExpanded
              />
            ) : null}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root
        open={deleteConfirmOpen}
        onOpenChange={(open) => {
          if (!deleting) setDeleteConfirmOpen(open);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/40 backdrop-blur-xs" />
          <Dialog.Content
            onEscapeKeyDown={(event) => {
              if (deleting) event.preventDefault();
            }}
            onPointerDownOutside={(event) => {
              if (deleting) event.preventDefault();
            }}
            className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 rounded-panel border border-border-soft bg-card p-6 font-sans text-text-primary shadow-modal outline-none"
          >
            <div className="flex flex-col items-center text-center">
              <span
                aria-hidden="true"
                className="grid size-12 place-items-center rounded-full bg-state-danger-bg text-state-danger"
              >
                <Trash2 className="size-5" />
              </span>
              <Dialog.Title className="mt-4 text-lg font-bold tracking-tight text-text-primary">
                Eliminar cliente
              </Dialog.Title>
              <Dialog.Description className="mt-2 text-sm leading-relaxed text-text-secondary">
                ¿Seguro que quieres eliminar a <span className="font-semibold text-text-primary">{fullName}</span>? Esta acción no se puede deshacer.
              </Dialog.Description>
            </div>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <Dialog.Close asChild>
                <button
                  type="button"
                  disabled={deleting}
                  className="inline-flex h-10 flex-1 items-center justify-center rounded-full bg-surface-subtle px-4 text-xs font-bold text-text-primary transition hover:bg-surface-muted-ui disabled:opacity-60"
                >
                  Cancelar
                </button>
              </Dialog.Close>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteClient()}
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-state-danger px-4 text-xs font-bold text-text-inverse transition hover:opacity-90 disabled:opacity-60"
              >
                {deleting ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    Eliminando...
                  </>
                ) : (
                  'Eliminar cliente'
                )}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {contactOpen ? (
        <InteractionModal
          altPhone={activeClient.altPhone}
          clientId={activeClient.id}
          clientName={fullName}
          phone={activeClient.phone}
          onClose={() => setContactOpen(false)}
          onSaved={refreshHistory}
        />
      ) : null}

      <ClientAccountStatementModal
        isOpen={statementOpen}
        client={activeClient}
        onClose={() => setStatementOpen(false)}
      />
    </div>
  );
}
