'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { InteractionModal } from '@/components/loans/collection-management-panel';
import { getClientLoanStats } from '@/components/loans/loan-detail.helpers';
import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';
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
import {
  buildReminderWhatsApp,
  loadWhatsAppSettings,
  openWhatsAppLink,
} from '@/lib/whatsapp-smart';
import { ClientCardsPanel } from './client-cards-panel';
import { formatClientCedula, formatClientPhone } from './client-detail.helpers';
import { ClientDocumentsTab } from './client-documents-tab';
import { ClientHistoryTab, ClientInfoGrid, ClientNotesBody } from './client-history-notes';
import { ClientLoansTab, isOpen, punctualityScore } from './client-loans-tab';
import { parseClientNotes } from './client-notes';
import { ClientProfileEditPanel } from './client-profile-edit-panel';
import type { ClientDetail, LoanSummary } from '@inversiones/shared';
import {
  ArrowLeft,
  Ban,
  CircleCheck,
  CreditCard,
  FolderOpen,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  PhoneCall,
  Plus,
  Trash2,
  UserRound,
  Wallet,
  X,
} from 'lucide-react';

const tabs = ['Préstamos', 'Tarjetas', 'Documentos', 'Notas', 'Historial', 'Perfil'] as const;
type ClientTab = (typeof tabs)[number];

function formatWaPhone(phone: string | null | undefined) {
  const digits = phone?.replace(/\D/g, '') ?? '';
  if (digits.length < 7) return null;
  return digits.length === 10 ? `1${digits}` : digits;
}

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

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${
        active
          ? 'bg-state-success-bg text-state-success ring-state-success/20'
          : 'bg-surface-muted-ui text-text-secondary ring-border-soft'
      }`}
    >
      {active ? 'Activo' : 'Inactivo'}
    </span>
  );
}

export function ClientDetailPage({ clientId }: { clientId: number }) {
  const router = useRouter();
  const { can, canAny } = usePermissions();
  const canEditClient = can('clients.edit');
  const canDeleteClient = can('clients.delete');
  const canCreateLoan = can('loans.create');
  const canEditLoan = canAny(['loans.edit', 'loans.editConditions']);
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
  const firstActiveLoan = collectibleLoans[0];
  const reminderLoanSummary = resolveReminderFromActiveLoans(collectibleLoans);
  const waPhone = formatWaPhone(activeClient.phone);
  const notesCount = parseClientNotes(activeClient.notes).length;
  const documentsCount = documentCounts?.clientId === activeClient.id ? documentCounts.count : null;
  const hasCreditLimit =
    activeClient.creditLimit != null && Number.isFinite(Number(activeClient.creditLimit));

  const handleSmartWhatsApp = async () => {
    if (!waPhone || sendingWa) return;
    if (!reminderLoanSummary) {
      openWhatsAppLink(`https://wa.me/${waPhone}`);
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
      openWhatsAppLink(reminder.url ?? `https://wa.me/${waPhone}`);
    } catch {
      openWhatsAppLink(`https://wa.me/${waPhone}`);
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
    if (
      !window.confirm('¿Estás seguro de eliminar este cliente? Esta acción no se puede deshacer.')
    )
      return;
    deletingClientRef.current = true;
    setDeleting(true);
    setActionError('');
    try {
      await deleteClient(clientId);
      invalidateAfterClientMutation(clientId);
      router.push('/clientes');
    } catch {
      setDeleting(false);
      setActionError('No se pudo eliminar el cliente. Inténtalo de nuevo.');
    } finally {
      deletingClientRef.current = false;
    }
  };

  return (
    <div className="flex min-h-[calc(100dvh-4rem-env(safe-area-inset-top))] w-full flex-col gap-6 bg-page px-4 pb-6 pt-2 font-sans text-text-primary tabular-nums sm:px-6 lg:min-h-[calc(100dvh-76px)] xl:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/clientes" className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted transition hover:text-primary">
          <ArrowLeft className="size-3.5" /> Clientes
        </Link>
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
        <div className="flex flex-col justify-between gap-4 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 sm:col-span-2 sm:p-6 xl:col-span-6">
          <div className="flex min-w-0 items-center gap-4">
            {activeClient.photo ? (
              <div
                aria-label={fullName}
                className="size-14 shrink-0 rounded-[20px] bg-surface-subtle bg-cover bg-center ring-1 ring-border-soft sm:size-16"
                role="img"
                style={{ backgroundImage: `url(${activeClient.photo})` }}
              />
            ) : (
              <div className="flex size-14 shrink-0 items-center justify-center rounded-[20px] bg-primary-soft text-lg font-extrabold text-primary ring-1 ring-primary-border/60 sm:size-16">
                {getInitials(activeClient.firstName, activeClient.lastName)}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold leading-tight tracking-tight text-text-primary [overflow-wrap:anywhere] sm:text-2xl">{fullName}</h1>
                <StatusBadge active={activeClient.active} />
                {activeClient.blacklisted ? (
                  <span
                    title={
                      activeClient.blacklistReason?.trim()
                        ? `Lista negra: ${activeClient.blacklistReason.trim()}`
                        : 'Cliente bloqueado en lista negra'
                    }
                    className="inline-flex max-w-full items-center gap-1 rounded-full bg-state-danger-bg px-2.5 py-0.5 text-xs font-semibold text-state-danger ring-1 ring-inset ring-state-danger/25"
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
                  <span className="inline-flex items-center rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary ring-1 ring-inset ring-primary-border tabular-nums">
                    Límite:{' '}
                    {formatDop(Number(activeClient.creditLimit), {
                      space: true,
                      decimals: Number.isInteger(Number(activeClient.creditLimit)) ? 0 : 2,
                    })}
                  </span>
                ) : null}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-muted">
                {!activeClient.identification?.trim() && !activeClient.phone?.trim() ? (
                  canEditClient ? (
                    <Link href={`/clientes/${clientId}/editar`} className="font-medium text-primary hover:underline">
                      Completar teléfono o cédula →
                    </Link>
                  ) : null
                ) : (
                  <>
                    {activeClient.identification?.trim() ? <span>{formatClientCedula(activeClient.identification)} ·</span> : null}
                    {activeClient.phone?.trim() ? (
                      <><a href={`tel:${activeClient.phone}`} className="font-medium text-text-secondary hover:text-primary">{formatClientPhone(activeClient.phone)}</a><span aria-hidden="true">·</span></>
                    ) : null}
                    {activeClient.city?.trim() || activeClient.address?.trim() ? (
                      <span className="max-w-full truncate sm:max-w-56" title={activeClient.city?.trim() || activeClient.address?.trim()}>{activeClient.city?.trim() || activeClient.address?.trim()} ·</span>
                    ) : null}
                  </>
                )}
                <span>Cliente desde {since}</span>
              </div>
              {((activeClient.cards?.length ?? 0) > 0 || activeClient.payrollDay) && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {(activeClient.cards ?? []).map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setActiveTab('Tarjetas')}
                      className="inline-flex items-center gap-1.5 rounded-full bg-surface-subtle px-2.5 py-1 text-xs font-semibold text-text-secondary transition hover:bg-surface-muted-ui hover:text-text-primary"
                    >
                      <CreditCard className="size-3" aria-hidden="true" />
                      <span>{card.bank}</span>
                      <span className="tabular-nums">•••• {card.last4}</span>
                    </button>
                  ))}
                  {activeClient.payrollDay ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab('Tarjetas')}
                      className="inline-flex items-center rounded-full bg-surface-subtle px-2.5 py-1 text-xs font-semibold text-text-secondary transition hover:bg-surface-muted-ui hover:text-text-primary"
                    >
                      {activeClient.payrollDay === '15_30'
                        ? 'Nómina 15 y 30'
                        : `Nómina día ${activeClient.payrollDay}`}
                    </button>
                  ) : null}
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-border-soft pt-4 text-xs font-bold">
            {canCreateLoan && (
              <Link
                href={`/prestamos/nuevo?cliente=${clientId}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 font-bold text-text-inverse shadow-action transition hover:bg-primary-hover"
              >
                <Plus className="size-4" /> Préstamo
              </Link>
            )}
            <button
              type="button"
              aria-label="Contactar cliente"
              onClick={() => setContactOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary-soft px-3.5 font-semibold text-primary transition hover:bg-primary-border/60"
            >
              <PhoneCall className="size-3.5" /> Contactar
            </button>
            {waPhone &&
              (reminderLoanSummary ? (
                <button
                  type="button"
                  disabled={sendingWa}
                  onClick={() => void handleSmartWhatsApp()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-surface-subtle px-3.5 font-semibold text-text-primary transition hover:bg-surface-muted-ui disabled:opacity-60"
                >
                  {sendingWa ? (
                    <Loader2 className="size-3.5 animate-spin text-state-success" />
                  ) : (
                    <MessageCircle className="size-3.5 text-state-success" />
                  )}
                  WhatsApp
                </button>
              ) : (
                <a
                  href={`https://wa.me/${waPhone}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-surface-subtle px-3.5 font-semibold text-text-primary transition hover:bg-surface-muted-ui"
                >
                  <MessageCircle className="size-3.5 text-state-success" /> WhatsApp
                </a>
              ))}
            {(canEditClient || canDeleteClient || (canEditLoan && firstActiveLoan)) && (
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  aria-label="Más acciones"
                  className="ml-auto inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:bg-surface-muted-ui hover:text-text-primary"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  sideOffset={6}
                  className="z-50 min-w-48 overflow-hidden rounded-[20px] border border-border-soft bg-card p-1.5 shadow-modal"
                >
                  {canEditClient && (
                    <DropdownMenu.Item
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none focus:bg-surface-subtle hover:bg-surface-subtle hover:text-text-primary"
                      onSelect={() => {
                        setActiveTab('Perfil');
                        setEditingProfile(true);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar cliente
                    </DropdownMenu.Item>
                  )}
                  {canEditLoan && firstActiveLoan && (
                    <DropdownMenu.Item asChild>
                      <Link
                        href={`/prestamos/${firstActiveLoan.id}/editar`}
                        className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary outline-none focus:bg-surface-subtle hover:bg-surface-subtle hover:text-text-primary"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        Editar préstamo
                      </Link>
                    </DropdownMenu.Item>
                  )}
                  {canDeleteClient && (canEditClient || (canEditLoan && firstActiveLoan)) && (
                    <DropdownMenu.Separator className="mx-2 my-1 border-t border-border-soft" />
                  )}
                  {canDeleteClient && (
                    <DropdownMenu.Item
                      disabled={deleting}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-state-danger outline-none hover:bg-state-danger-bg"
                      onSelect={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        if (deleting) return;
                        void handleDeleteClient();
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {deleting ? 'Eliminando...' : 'Eliminar cliente'}
                    </DropdownMenu.Item>
                  )}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
            )}
          </div>
        </div>

        <div className="iwm-liquidity-gradient relative flex flex-col justify-between gap-4 overflow-hidden rounded-panel p-5 text-white shadow-[0_18px_36px_-16px_rgba(11,130,80,0.38)] sm:col-span-1 sm:p-6 xl:col-span-3">
          <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-12 size-36 rounded-full bg-white/8" />
          <div className="relative z-10 flex items-center justify-between gap-3">
            <p className="text-xs font-semibold text-white/90">Saldo pendiente</p>
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-white/15 text-white">
              <Wallet className="size-5" aria-hidden="true" />
            </span>
          </div>
          <div className="relative z-10 min-w-0">
            <ScaledMoney value={totalBalance} decimals={Number.isInteger(totalBalance) ? 0 : 2} className="block truncate text-2xl font-extrabold tracking-tight text-white" prefixClassName="text-white/75" />
            <p className="mt-1.5 text-xs font-medium text-white/90 tabular-nums">
              {activeLoans} {activeLoans === 1 ? 'activo' : 'activos'} · {paidLoansCount} {paidLoansCount === 1 ? 'saldado' : 'saldados'}
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 sm:col-span-1 sm:p-6 xl:col-span-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold text-text-muted">Total pagado</p>
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-600 text-white shadow-lg shadow-emerald-600/25">
              <CircleCheck className="size-5" aria-hidden="true" />
            </span>
          </div>
          <div className="min-w-0">
            <ScaledMoney value={totalPaid} decimals={0} className="block truncate text-2xl font-extrabold tracking-tight text-text-primary" prefixClassName="text-text-muted" />
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                <span className="text-state-success">{recoveryPct}% recuperado</span>
              </div>
              <div aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted-ui">
                <div className="h-full rounded-full bg-accent-lime transition-all duration-300" style={{ width: `${recoveryPct}%` }} />
              </div>
            </div>
          </div>
        </div>
      </header>

      <ClientCreditIntelligenceCard clientId={activeClient.id} variant="full" />

      <section aria-label="Expediente del cliente" className="flex min-h-[440px] flex-1 flex-col overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft px-6 py-4">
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
                  className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition ${activeTab === tab ? 'bg-primary text-text-inverse shadow-action' : 'text-text-secondary hover:text-text-primary'}`}
                >
                  {tab}
                  {count != null ? (
                    <span className={`rounded-full px-1.5 py-0.5 text-xs tabular-nums ${activeTab === tab ? 'bg-white/20 text-text-inverse' : 'bg-surface-muted-ui text-text-muted'}`}>
                      {count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          {activeTab === 'Tarjetas' ? (
            <span className="text-xs font-medium text-text-muted">Bóveda cifrada · Solo últimos 4 dígitos</span>
          ) : activeTab === 'Perfil' && canEditClient ? (
            <button
              type="button"
              onClick={() => setEditingProfile((v) => !v)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3.5 text-xs font-bold text-primary transition hover:bg-primary hover:text-text-inverse"
            >
              {editingProfile ? (
                <>
                  <X className="size-3.5" /> Cancelar edición
                </>
              ) : (
                <>
                  <Pencil className="size-3.5" /> Editar perfil
                </>
              )}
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
        <div hidden={activeTab !== 'Documentos'}>
          <ClientDocumentsTab key={`docs-${activeClient.id}`} clientId={activeClient.id} onCountChange={updateDocumentsCount} />
        </div>
        <div hidden={activeTab !== 'Notas'}>
          <ClientNotesBody
            key={`notes-${activeClient.id}`}
            client={activeClient}
            onNotesChange={(notes) => {
              invalidateAfterClientMutation(clientId);
              refreshHistory();
              setClientData((current) => (current ? { ...current, notes } : current));
            }}
          />
        </div>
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
    </div>
  );
}
