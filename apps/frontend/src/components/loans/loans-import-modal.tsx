'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderPlus,
  Loader2,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { normalizePersonLookupKey, stripCedulaDigits } from '@inversiones/shared';
import { getClients, type ClientListItem } from '@/lib/api/clients';
import { importLoans } from '@/lib/api/loans';
import {
  invalidateAfterClientMutation,
  invalidateAfterLoanMutation,
} from '@/lib/cache-invalidation';
import { formatDop } from '@/lib/currency';
import {
  downloadWorkbookXlsx,
  mapImportedLoanRows,
  parseSpreadsheetFile,
  type ExcelColumn,
  type MappedImportLoanRow,
} from '@/lib/excel-io';
import { toast } from '@/lib/toast';

export interface LoansImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported?: () => void;
}

const LOAN_TEMPLATE_COLUMNS: ExcelColumn[] = [
  { header: '#', key: 'legacyLoanNumber', type: 'string', width: 10 },
  { header: 'NOMBRE', key: 'clientFullName', type: 'string', width: 28 },
  { header: 'CEDULA', key: 'clientIdentification', type: 'string', width: 16 },
  { header: 'CELULAR', key: 'clientPhone', type: 'string', width: 16 },
  { header: 'CUOTAS', key: 'progress', type: 'string', width: 10 },
  { header: '%', key: 'rate', type: 'number', width: 10 },
  { header: 'FRECUENCIA', key: 'frequency', type: 'string', width: 14 },
  { header: 'CAPITAL', key: 'principal', type: 'currency', width: 16 },
  { header: 'CUOTA', key: 'installmentAmount', type: 'currency', width: 14 },
  { header: 'PENDIENTES', key: 'pending', type: 'string', width: 14 },
  { header: 'MORA PENDIENTE', key: 'mora', type: 'currency', width: 14 },
  { header: 'FECHA de INICIO', key: 'startDate', type: 'string', width: 14 },
  { header: 'Prox. Cuota', key: 'nextPaymentDate', type: 'string', width: 14 },
  { header: 'CARTERA', key: 'portfolioName', type: 'string', width: 20 },
];

const LOAN_TEMPLATE_SAMPLE_ROWS: Array<Record<string, unknown>> = [
  {
    legacyLoanNumber: '3291',
    clientFullName: 'Valerio Reyes Vargas',
    clientIdentification: '061-0024259-0',
    clientPhone: '849-384-6386',
    progress: '5/∞',
    rate: 7,
    frequency: 'MENSUAL',
    principal: 2000,
    installmentAmount: 140,
    pending: '0 cuotas',
    mora: 0,
    startDate: '2026-08-23',
    nextPaymentDate: '2027-01-25',
    portfolioName: '',
  },
  {
    legacyLoanNumber: '2891',
    clientFullName: 'Yesenia Leonardo',
    clientIdentification: '',
    clientPhone: '829-555-0190',
    progress: '7/18',
    rate: 2.5,
    frequency: 'MENSUAL',
    principal: 100000,
    installmentAmount: 8050,
    pending: '1 cuotas',
    mora: 403,
    startDate: '2026-04-30',
    nextPaymentDate: '2026-12-30',
    portfolioName: 'Regalia 2026',
  },
];

interface ClientMatchIndex {
  byCedula: Map<string, ClientListItem>;
  byName: Map<string, ClientListItem>;
  loaded: boolean;
}

type RowClientMatch =
  | { kind: 'matched'; client: ClientListItem; via: 'cédula' | 'nombre' }
  | { kind: 'create' }
  | { kind: 'missing' };

export function roundImportCuotaToHundred(amount: number): number {
  return amount > 0 ? Math.max(100, Math.round(amount / 100) * 100) : 0;
}

function formatMoneyClean(value: number): string {
  const decimals = Math.abs(value - Math.round(value)) < 0.005 ? 0 : 2;
  return formatDop(value, { space: true, decimals });
}

export function LoansImportModal({ open, onClose, onImported }: LoansImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<MappedImportLoanRow[]>([]);
  const [showAllRows, setShowAllRows] = useState(false);
  const [autoCreateClients, setAutoCreateClients] = useState(true);
  const [autoCreatePortfolios, setAutoCreatePortfolios] = useState(true);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ processed: number; total: number } | null>(
    null,
  );
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [serverRowErrors, setServerRowErrors] = useState<
    Array<{ row: number; legacyLoanNumber?: string | null; clientFullName?: string | null; message: string }>
  >([]);
  const [clientIndex, setClientIndex] = useState<ClientMatchIndex>({
    byCedula: new Map(),
    byName: new Map(),
    loaded: false,
  });
  const loadingClients = open && !clientIndex.loaded;

  useEffect(() => {
    if (!open || clientIndex.loaded) return;
    let cancelled = false;

    async function loadClientIndex() {
      const byCedula = new Map<string, ClientListItem>();
      const byName = new Map<string, ClientListItem>();
      try {
        const PAGE = 200;
        let skip = 0;
        let total = 0;
        do {
          const result = await getClients(undefined, PAGE, skip, 'ALL');
          total = result.total;
          for (const client of result.data) {
            const digits = stripCedulaDigits(client.identification);
            if (digits && !/^0+$/.test(digits) && !byCedula.has(digits)) {
              byCedula.set(digits, client);
            }
            const nameKey = normalizePersonLookupKey(`${client.firstName} ${client.lastName}`);
            if (nameKey && !byName.has(nameKey)) {
              byName.set(nameKey, client);
            }
          }
          if (result.data.length === 0) break;
          skip += result.data.length;
        } while (skip < total && skip < 4000);
      } catch {
        // Non-blocking: backend still resolves clients authoritatively during import.
      } finally {
        if (!cancelled) {
          setClientIndex({ byCedula, byName, loaded: true });
        }
      }
    }

    void loadClientIndex();
    return () => {
      cancelled = true;
    };
  }, [open, clientIndex.loaded]);

  function resetState() {
    setFileName('');
    setRows([]);
    setShowAllRows(false);
    setParsing(false);
    setImporting(false);
    setImportProgress(null);
    setDragging(false);
    setError('');
    setServerRowErrors([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleClose() {
    if (importing) return;
    resetState();
    onClose();
  }

  function handleDownloadTemplate() {
    try {
      downloadWorkbookXlsx('plantilla-prestamos-iwm.xlsx', [
        {
          name: 'Préstamos',
          columns: LOAN_TEMPLATE_COLUMNS,
          rows: LOAN_TEMPLATE_SAMPLE_ROWS,
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo descargar la plantilla de Excel.',
      );
    }
  }

  async function processFile(file?: File) {
    if (!file) return;
    setParsing(true);
    setError('');
    setServerRowErrors([]);
    setFileName(file.name);
    try {
      const parsed = await parseSpreadsheetFile(file);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        setRows([]);
        setError('El archivo seleccionado no contiene filas de préstamos para importar.');
        return;
      }
      const mapped = mapImportedLoanRows(parsed.headers, parsed.rows);
      if (mapped.length === 0) {
        setRows([]);
        setError('No se encontraron préstamos válidos en la hoja seleccionada.');
        return;
      }
      setShowAllRows(false);
      setRows(mapped);
    } catch (err) {
      setRows([]);
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo leer el archivo. Usa un documento .xlsx o .csv válido.',
      );
    } finally {
      setParsing(false);
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    void processFile(selected);
    event.target.value = '';
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer.files?.[0];
    void processFile(dropped);
  }

  const rowMatches = useMemo(() => {
    const map = new Map<number, RowClientMatch>();
    for (const row of rows) {
      const cedulaDigits = stripCedulaDigits(row.data.clientIdentification);
      if (cedulaDigits && !/^0+$/.test(cedulaDigits)) {
        const hit = clientIndex.byCedula.get(cedulaDigits);
        if (hit) {
          map.set(row.rowNumber, { kind: 'matched', client: hit, via: 'cédula' });
          continue;
        }
      }
      const nameKey = normalizePersonLookupKey(row.data.clientFullName);
      if (nameKey) {
        const hit = clientIndex.byName.get(nameKey);
        if (hit) {
          map.set(row.rowNumber, { kind: 'matched', client: hit, via: 'nombre' });
          continue;
        }
      }
      map.set(row.rowNumber, autoCreateClients ? { kind: 'create' } : { kind: 'missing' });
    }
    return map;
  }, [rows, clientIndex, autoCreateClients]);

  const validRows = useMemo(
    () =>
      rows.filter((row) => {
        if (row.error) return false;
        const match = rowMatches.get(row.rowNumber);
        return autoCreateClients || match?.kind === 'matched';
      }),
    [rows, rowMatches, autoCreateClients],
  );

  const stats = useMemo(() => {
    let matchedCount = 0;
    let toCreateCount = 0;
    let indefiniteCount = 0;
    let fixedCount = 0;
    const portfolios = new Set<string>();
    for (const row of rows) {
      if (row.error) continue;
      if (row.data.interestType === 'INDEFINITE') indefiniteCount += 1;
      else fixedCount += 1;
      if (row.data.portfolioName) portfolios.add(row.data.portfolioName);
      const match = rowMatches.get(row.rowNumber);
      if (match?.kind === 'matched') matchedCount += 1;
      else if (match?.kind === 'create') toCreateCount += 1;
    }
    return {
      matchedCount,
      toCreateCount,
      indefiniteCount,
      fixedCount,
      portfolioCount: portfolios.size,
    };
  }, [rows, rowMatches]);

  const visibleRows = showAllRows ? rows : rows.slice(0, 100);

  async function handleImport() {
    if (importing || validRows.length === 0) return;
    setImporting(true);
    setImportProgress({ processed: 0, total: validRows.length });
    setError('');
    setServerRowErrors([]);

    try {
      const CHUNK_SIZE = 25;
      let totalImported = 0;
      let totalCreatedClients = 0;
      let totalCreatedPortfolios = 0;
      let totalSkipped = 0;
      const collectedErrors: Array<{
        row: number;
        legacyLoanNumber?: string | null;
        clientFullName?: string | null;
        message: string;
      }> = [];

      for (let offset = 0; offset < validRows.length; offset += CHUNK_SIZE) {
        const chunk = validRows.slice(offset, offset + CHUNK_SIZE);
        const result = await importLoans({
          loans: chunk.map((row) => row.data),
          autoCreateClients,
          autoCreatePortfolios,
          skipDuplicates: true,
        });

        totalImported += result.imported ?? 0;
        totalCreatedClients += result.createdClients ?? 0;
        totalCreatedPortfolios += result.createdPortfolios ?? 0;
        totalSkipped += result.skipped ?? 0;

        if (result.errors?.length) {
          for (const item of result.errors) {
            const sourceRow = chunk[Math.max(0, (item.row ?? 1) - 1)];
            collectedErrors.push({
              row: sourceRow?.rowNumber ?? offset + (item.row ?? 1),
              legacyLoanNumber: item.legacyLoanNumber ?? sourceRow?.data.legacyLoanNumber ?? null,
              clientFullName: item.clientFullName ?? sourceRow?.data.clientFullName ?? null,
              message: item.message,
            });
          }
        }

        setImportProgress({
          processed: Math.min(offset + chunk.length, validRows.length),
          total: validRows.length,
        });
      }

      invalidateAfterLoanMutation({ includeCash: false });
      if (totalCreatedClients > 0) invalidateAfterClientMutation();
      setClientIndex((prev) => ({ ...prev, loaded: false }));

      if (totalImported > 0) {
        const extras: string[] = [];
        if (totalCreatedClients > 0) extras.push(`${totalCreatedClients} clientes nuevos`);
        if (totalCreatedPortfolios > 0) extras.push(`${totalCreatedPortfolios} carteras nuevas`);
        if (totalSkipped > 0) extras.push(`${totalSkipped} duplicados omitidos`);
        const suffix = extras.length > 0 ? ` (${extras.join(', ')})` : '';
        toast.success(
          `Se importaron ${totalImported} ${totalImported === 1 ? 'préstamo' : 'préstamos'}${suffix}.`,
        );
        onImported?.();
        resetState();
        onClose();
        return;
      }

      if (collectedErrors.length > 0) {
        setServerRowErrors(collectedErrors);
      }
      setError(
        totalSkipped > 0
          ? `No se crearon préstamos nuevos (${totalSkipped} ya estaban importados).`
          : 'No se pudo importar ningún préstamo del archivo.',
      );
    } catch (err: unknown) {
      let message = 'Ocurrió un error al importar los préstamos. Inténtalo nuevamente.';
      if (err && typeof err === 'object') {
        const axiosErr = err as {
          code?: string;
          response?: { data?: Record<string, unknown> };
        };
        const responseData = axiosErr.response?.data;
        if (responseData) {
          if (Array.isArray(responseData.message)) message = responseData.message.join(' ');
          else if (responseData.message) message = String(responseData.message);
          else if (responseData.error) message = String(responseData.error);
        } else if (axiosErr.code === 'ECONNABORTED') {
          message =
            'El lote tardó demasiado en responder. Vuelve a pulsar Importar para continuar sin duplicar los préstamos ya guardados.';
        }
      }
      setError(message);
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) handleClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/45 backdrop-blur-[1px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100vw-2rem)] max-w-5xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[20px] border border-border-soft bg-card text-text-primary shadow-modal focus:outline-none dark:ring-1 dark:ring-white/5">
          <div className="iwm-client-hero-gradient relative flex shrink-0 items-start justify-between gap-4 px-6 py-5 text-white">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-8 -top-10 size-32 rounded-full bg-white/10"
            />
            <div className="relative flex min-w-0 items-start gap-3.5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white/15 text-white">
                <FileSpreadsheet className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <Dialog.Title className="text-lg font-bold tracking-tight text-white">
                  Importar préstamos desde Excel o CSV
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-white/85">
                  Vincula automáticamente cada préstamo por cédula o nombre, adapta las cuotas
                  automáticamente a múltiplos de RD$ 100 y no altera la caja del día.
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Cerrar importador de préstamos"
                disabled={importing}
                className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-50"
              >
                <X className="size-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="modal-scroll flex-1 space-y-5 overflow-y-auto p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-subtle p-4">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-text-primary">
                  <input
                    type="checkbox"
                    checked={autoCreateClients}
                    onChange={(event) => setAutoCreateClients(event.target.checked)}
                    className="size-4 rounded accent-action-primary"
                  />
                  Crear clientes faltantes
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-text-primary">
                  <input
                    type="checkbox"
                    checked={autoCreatePortfolios}
                    onChange={(event) => setAutoCreatePortfolios(event.target.checked)}
                    className="size-4 rounded accent-action-primary"
                  />
                  Crear carteras faltantes
                </label>
                {loadingClients ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-text-muted">
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    Indexando clientes...
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-primary-border bg-primary-soft px-4 text-xs font-bold text-primary transition hover:bg-action-primary-hover hover:text-action-foreground"
              >
                <Download className="size-3.5" aria-hidden="true" />
                Plantilla (.xlsx)
              </button>
            </div>

            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-6 text-center transition ${
                dragging
                  ? 'border-primary bg-primary-soft'
                  : 'border-border-strong-ui bg-surface-subtle/50 hover:border-primary/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.csv"
                aria-label="Seleccionar archivo Excel de préstamos"
                onChange={handleFileChange}
                className="hidden"
              />
              <span className="flex size-11 items-center justify-center rounded-full bg-card text-primary shadow-soft">
                {parsing ? (
                  <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="size-5" aria-hidden="true" />
                )}
              </span>
              <p className="mt-2.5 text-sm font-bold text-text-primary">
                {fileName || 'Selecciona o arrastra tu Excel de préstamos (.xlsx o .csv)'}
              </p>
              <p className="mt-1 text-xs text-text-muted">
                Compatible con exportaciones del sistema anterior (indefinidos, cuota fija, cuotas
                adaptadas a múltiplos de RD$ 100, mora y carteras).
              </p>
              <button
                type="button"
                disabled={parsing || importing}
                onClick={() => fileInputRef.current?.click()}
                className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle disabled:opacity-50"
              >
                <FileSpreadsheet className="size-3.5 text-primary" aria-hidden="true" />
                {fileName ? 'Cambiar archivo' : 'Elegir archivo (.xlsx, .csv)'}
              </button>
            </div>

            {error ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-state-danger/25 bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p>{error}</p>
                  {serverRowErrors.length > 0 ? (
                    <ul className="space-y-0.5 text-[11px] font-medium">
                      {serverRowErrors.slice(0, 6).map((item, idx) => (
                        <li key={`${item.row}-${idx}`} className="tabular-nums">
                          Fila {item.row}
                          {item.legacyLoanNumber ? ` (#${item.legacyLoanNumber})` : ''}:{' '}
                          {item.message}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            ) : null}

            {rows.length > 0 ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted">
                    Vista previa de préstamos
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold tabular-nums">
                    <span className="inline-flex items-center rounded-full bg-surface-subtle px-2.5 py-1 text-text-secondary">
                      {rows.length} préstamos ({stats.indefiniteCount} indef. · {stats.fixedCount}{' '}
                      fijos)
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-state-success-bg px-2.5 py-1 text-state-success">
                      <UserCheck className="size-3.5" aria-hidden="true" />
                      {stats.matchedCount} vinculados
                    </span>
                    {stats.toCreateCount > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-state-info-bg px-2.5 py-1 text-state-info">
                        <UserPlus className="size-3.5" aria-hidden="true" />
                        {stats.toCreateCount} clientes por crear
                      </span>
                    ) : null}
                    {stats.portfolioCount > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 text-primary">
                        <FolderPlus className="size-3.5" aria-hidden="true" />
                        {stats.portfolioCount} carteras
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="max-h-72 overflow-auto rounded-2xl border border-border-soft bg-card">
                  <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b border-border-soft bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                      <tr>
                        <th className="px-3.5 py-2.5">#</th>
                        <th className="px-3.5 py-2.5">Cliente</th>
                        <th className="px-3.5 py-2.5">Tipo / Progreso</th>
                        <th className="px-3.5 py-2.5 text-right">Capital</th>
                        <th className="px-3.5 py-2.5 text-right">Cuota</th>
                        <th className="px-3.5 py-2.5 text-right">Pend. / Mora</th>
                        <th className="px-3.5 py-2.5">Cartera</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-soft">
                      {visibleRows.map((row) => {
                        const match = rowMatches.get(row.rowNumber);
                        const adaptedCuota = roundImportCuotaToHundred(row.data.installmentAmount);
                        const capitalDisplay =
                          row.data.interestType === 'INDEFINITE' &&
                          row.data.remainingPrincipal &&
                          row.data.remainingPrincipal > 0
                            ? row.data.remainingPrincipal
                            : row.data.principal;

                        return (
                          <tr
                            key={row.rowNumber}
                            className={
                              row.error || match?.kind === 'missing'
                                ? 'bg-state-danger-bg/40'
                                : 'transition-colors hover:bg-surface-subtle/60'
                            }
                          >
                            <td className="px-3.5 py-2.5 font-semibold text-text-muted tabular-nums">
                              {row.data.legacyLoanNumber ? `#${row.data.legacyLoanNumber}` : `F${row.rowNumber}`}
                            </td>
                            <td className="px-3.5 py-2.5">
                              <span
                                className="block max-w-52 truncate font-semibold text-text-primary"
                                title={row.data.clientFullName}
                              >
                                {row.data.clientFullName || '—'}
                              </span>
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                {row.error ? (
                                  <span className="inline-flex items-center rounded-full bg-state-danger-bg px-2 py-0.5 text-[10.5px] font-semibold text-state-danger">
                                    {row.error}
                                  </span>
                                ) : match?.kind === 'matched' ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-state-success-bg px-2 py-0.5 text-[10.5px] font-semibold text-state-success">
                                    <CheckCircle2 className="size-3" aria-hidden="true" />
                                    Cliente #{match.client.id} ({match.via})
                                  </span>
                                ) : match?.kind === 'create' ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-state-info-bg px-2 py-0.5 text-[10.5px] font-semibold text-state-info">
                                    <UserPlus className="size-3" aria-hidden="true" />
                                    Se creará cliente
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center rounded-full bg-state-danger-bg px-2 py-0.5 text-[10.5px] font-semibold text-state-danger">
                                    Cliente no encontrado
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-3.5 py-2.5 tabular-nums">
                              <span className="block font-semibold text-text-primary">
                                {row.data.interestType === 'INDEFINITE' ? 'Indefinido' : 'Fijo'} ·{' '}
                                {row.progressLabel}
                              </span>
                              <span className="block text-[11px] text-text-muted">
                                {row.data.monthlyInterestRate}% ·{' '}
                                {row.data.paymentFrequency === 'BIWEEKLY'
                                  ? 'Quincenal'
                                  : row.data.paymentFrequency === 'WEEKLY'
                                    ? 'Semanal'
                                    : row.data.paymentFrequency === 'DAILY'
                                      ? 'Diario'
                                      : 'Mensual'}
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-semibold text-text-primary tabular-nums">
                              {formatMoneyClean(capitalDisplay)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right tabular-nums">
                              <span className="block font-bold text-primary">
                                {formatMoneyClean(adaptedCuota)}
                              </span>
                              {adaptedCuota !== row.data.installmentAmount ? (
                                <span className="block text-[10.5px] text-text-muted tabular-nums">
                                  Excel: {formatMoneyClean(row.data.installmentAmount)}
                                </span>
                              ) : null}
                            </td>
                            <td className="px-3.5 py-2.5 text-right tabular-nums">
                              <span className="block font-semibold text-text-primary">
                                {row.data.pendingInstallments
                                  ? `${row.data.pendingInstallments} pend.`
                                  : 'Al día'}
                              </span>
                              {row.data.pendingLateFee && row.data.pendingLateFee > 0 ? (
                                <span className="block text-[11px] font-semibold text-state-danger">
                                  Mora {formatMoneyClean(row.data.pendingLateFee)}
                                </span>
                              ) : null}
                            </td>
                            <td className="px-3.5 py-2.5 text-text-secondary">
                              {row.data.portfolioName ? (
                                <span className="inline-flex max-w-36 truncate rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-text-primary">
                                  {row.data.portfolioName}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {rows.length > 100 && !showAllRows ? (
                  <div className="flex items-center justify-between gap-2 text-xs text-text-muted">
                    <span className="tabular-nums">
                      Mostrando 100 de {rows.length} préstamos en vista previa.
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllRows(true)}
                      className="rounded-full border border-border-soft bg-card px-3 py-1 font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary"
                    >
                      Mostrar todos los {rows.length}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border-soft bg-surface-subtle/50 px-6 py-4">
            <p className="text-xs text-text-muted tabular-nums">
              {importProgress
                ? `Importando ${importProgress.processed} de ${importProgress.total} préstamos...`
                : validRows.length > 0
                  ? 'Los préstamos ya importados con el mismo número se omiten automáticamente.'
                  : 'Selecciona un archivo para previsualizar el emparejamiento de clientes.'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={importing}
                onClick={handleClose}
                className="inline-flex h-10 items-center justify-center rounded-full border border-border-strong-ui bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={importing || parsing || validRows.length === 0}
                onClick={() => void handleImport()}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-action-primary px-5 text-xs font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-50 tabular-nums"
              >
                {importing ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="size-4" aria-hidden="true" />
                )}
                {importing && importProgress
                  ? `${importProgress.processed} / ${importProgress.total}`
                  : `Importar ${validRows.length} ${validRows.length === 1 ? 'préstamo' : 'préstamos'}`}
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
