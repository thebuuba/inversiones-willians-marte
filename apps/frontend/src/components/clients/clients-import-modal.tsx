'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { validateDominicanCedula } from '@inversiones/shared';
import { importClients } from '@/lib/api/clients';
import { invalidateAfterClientMutation } from '@/lib/cache-invalidation';
import { formatDop } from '@/lib/currency';
import {
  downloadWorkbookXlsx,
  mapImportedClientRows,
  parseSpreadsheetFile,
  type ExcelColumn,
  type MappedImportClientRow,
} from '@/lib/excel-io';
import { toast } from '@/lib/toast';

export interface ClientsImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported?: () => void;
}

const TEMPLATE_COLUMNS: ExcelColumn[] = [
  { header: 'Nombres', key: 'firstName', type: 'string', width: 20 },
  { header: 'Apellidos', key: 'lastName', type: 'string', width: 22 },
  { header: 'Cédula', key: 'identification', type: 'string', width: 16 },
  { header: 'Teléfono', key: 'phone', type: 'string', width: 16 },
  { header: 'Dirección', key: 'address', type: 'string', width: 28 },
  { header: 'Ciudad', key: 'city', type: 'string', width: 18 },
  { header: 'Ocupación', key: 'occupation', type: 'string', width: 18 },
  { header: 'Ingreso mensual', key: 'monthlyIncome', type: 'currency', width: 16 },
  { header: 'Límite de crédito', key: 'creditLimit', type: 'currency', width: 18 },
  { header: 'Notas', key: 'notes', type: 'string', width: 28 },
];

const TEMPLATE_SAMPLE_ROWS: Array<Record<string, unknown>> = [
  {
    firstName: 'María Isabel',
    lastName: 'González Pérez',
    identification: '001-1234567-3',
    phone: '(809) 555-0142',
    address: 'Calle Duarte 45, Gazcue',
    city: 'Distrito Nacional',
    occupation: 'Comerciante',
    monthlyIncome: 65000,
    creditLimit: 120000,
    notes: 'Cliente referida con historial puntual',
  },
  {
    firstName: 'Juan Carlos',
    lastName: 'Martínez Rosario',
    identification: '402-2345678-7',
    phone: '(829) 555-0198',
    address: 'Av. Estrella Sadhalá 12',
    city: 'Santiago',
    occupation: 'Empleado privado',
    monthlyIncome: 48000,
    creditLimit: 85000,
    notes: 'Cobro quincenal por nómina',
  },
];

function CedulaRowBadge({
  identification,
  warning,
}: {
  identification?: string | null;
  warning?: string;
}) {
  if (!identification) {
    return (
      <span className="inline-flex items-center rounded-full bg-surface-subtle px-2 py-0.5 text-[10.5px] font-semibold text-text-muted">
        Sin cédula
      </span>
    );
  }

  const check = validateDominicanCedula(identification);
  if (check.valid && !warning) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-state-success-bg px-2 py-0.5 text-[10.5px] font-semibold text-state-success ring-1 ring-inset ring-state-success/20">
        <CheckCircle2 className="size-3 shrink-0" aria-hidden="true" />
        Cédula válida
      </span>
    );
  }

  const reason = warning || check.reason || 'Formato o dígito verificador no estándar';
  return (
    <span
      title={reason}
      className="inline-flex items-center gap-1 rounded-full bg-state-warning-bg px-2 py-0.5 text-[10.5px] font-semibold text-state-warning ring-1 ring-inset ring-state-warning/25"
    >
      <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
      Advertencia Módulo 10
    </span>
  );
}

export function ClientsImportModal({ open, onClose, onImported }: ClientsImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<MappedImportClientRow[]>([]);
  const [showAllRows, setShowAllRows] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ processed: number; total: number } | null>(
    null,
  );
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [serverRowErrors, setServerRowErrors] = useState<
    Array<{ row: number; message: string; identification?: string | null }>
  >([]);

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
      downloadWorkbookXlsx('plantilla-clientes-iwm.xlsx', [
        {
          name: 'Clientes',
          columns: TEMPLATE_COLUMNS,
          rows: TEMPLATE_SAMPLE_ROWS,
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo descargar la plantilla de Excel.',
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
        setError('El archivo seleccionado no contiene filas de clientes para importar.');
        return;
      }
      const mapped = mapImportedClientRows(parsed.headers, parsed.rows);
      if (mapped.length === 0) {
        setRows([]);
        setError('No se encontraron registros con datos en la hoja seleccionada.');
        return;
      }
      setShowAllRows(false);
      setRows(mapped);
    } catch (err) {
      setRows([]);
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo leer el archivo. Use un documento .xlsx o .csv válido.',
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

  const validRows = rows.filter((row) => !row.error);
  const errorRows = rows.filter((row) => Boolean(row.error));
  const warningRows = validRows.filter((row) => Boolean(row.cedulaWarning));
  const withCedulaCount = validRows.filter((row) => Boolean(row.data.identification)).length;
  const visibleRows = showAllRows ? rows : rows.slice(0, 100);

  async function handleImport() {
    if (importing || validRows.length === 0) return;
    setImporting(true);
    setImportProgress({ processed: 0, total: validRows.length });
    setError('');
    setServerRowErrors([]);
    try {
      const CHUNK_SIZE = 250;
      let totalImported = 0;
      let totalSkipped = 0;
      const collectedErrors: Array<{
        row: number;
        message: string;
        identification?: string | null;
      }> = [];

      for (let offset = 0; offset < validRows.length; offset += CHUNK_SIZE) {
        const chunk = validRows.slice(offset, offset + CHUNK_SIZE);
        const result = await importClients(chunk.map((row) => row.data));
        const chunkImported = result.imported ?? result.created ?? 0;
        totalImported += chunkImported;
        totalSkipped += result.skipped ?? 0;
        if (result.errors?.length) {
          for (const item of result.errors) {
            const sourceRow = chunk[Math.max(0, (item.row ?? 1) - 1)];
            collectedErrors.push({
              row: sourceRow?.rowNumber ?? offset + (item.row ?? 1),
              message: item.message ?? item.reason ?? 'No se pudo importar la fila',
              identification: item.identification ?? sourceRow?.data.identification ?? null,
            });
          }
        }
        setImportProgress({
          processed: Math.min(offset + chunk.length, validRows.length),
          total: validRows.length,
        });
      }

      invalidateAfterClientMutation();

      if (totalImported > 0) {
        const skippedLabel =
          totalSkipped > 0 ? ` (${totalSkipped} omitidos por duplicado)` : '';
        toast.success(
          `Se importaron ${totalImported} ${totalImported === 1 ? 'cliente' : 'clientes'}${skippedLabel}.`,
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
          ? `No se crearon clientes nuevos (${totalSkipped} registros ya existían).`
          : 'No se pudo importar ningún cliente del archivo.',
      );
    } catch (err: unknown) {
      let message = 'Ocurrió un error al importar los clientes. Inténtalo nuevamente.';
      if (err && typeof err === 'object') {
        const responseData = (err as { response?: { data?: Record<string, unknown> } }).response
          ?.data;
        if (responseData) {
          if (Array.isArray(responseData.message)) message = responseData.message.join(' ');
          else if (responseData.message) message = String(responseData.message);
          else if (responseData.error) message = String(responseData.error);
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
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100vw-2rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[20px] border border-border-soft bg-card text-text-primary shadow-modal focus:outline-none dark:ring-1 dark:ring-white/5">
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
                  Importar clientes desde Excel o CSV
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-white/85">
                  Carga masiva con validación automática de Cédula Dominicana (Módulo 10) y límite
                  de crédito.
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Cerrar ventana de importación"
                disabled={importing}
                className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-50"
              >
                <X className="size-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="modal-scroll flex-1 space-y-5 overflow-y-auto p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-subtle p-4">
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-bold text-text-primary">
                  ¿Primera vez importando una cartera?
                </p>
                <p className="text-xs text-text-secondary">
                  Descarga la plantilla oficial con columnas dominicanas listas para completar.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-primary-border bg-primary-soft px-4 text-xs font-bold text-primary transition hover:bg-action-primary-hover hover:text-action-foreground"
              >
                <Download className="size-3.5" aria-hidden="true" />
                Descargar plantilla (.xlsx)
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
                aria-label="Seleccionar archivo Excel o CSV"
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
                {fileName ? fileName : 'Selecciona o arrastra un archivo .xlsx o .csv'}
              </p>
              <p className="mt-1 text-xs text-text-muted">
                Reconoce encabezados como Nombres, Apellidos, Cédula, Teléfono, Ciudad y Límite de
                crédito.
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
                          Fila {item.row}: {item.message}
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
                    Vista previa del archivo
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold tabular-nums">
                    <span className="inline-flex items-center rounded-full bg-surface-subtle px-2.5 py-1 text-text-secondary">
                      {rows.length} {rows.length === 1 ? 'fila' : 'filas'}
                    </span>
                    <span className="inline-flex items-center rounded-full bg-state-success-bg px-2.5 py-1 text-state-success">
                      {validRows.length} {validRows.length === 1 ? 'válido' : 'válidos'}
                    </span>
                    <span className="inline-flex items-center rounded-full bg-primary-soft px-2.5 py-1 text-primary">
                      {withCedulaCount} con cédula
                    </span>
                    {warningRows.length > 0 ? (
                      <span className="inline-flex items-center rounded-full bg-state-warning-bg px-2.5 py-1 text-state-warning">
                        {warningRows.length} con cédula a revisar
                      </span>
                    ) : null}
                    {errorRows.length > 0 ? (
                      <span className="inline-flex items-center rounded-full bg-state-danger-bg px-2.5 py-1 text-state-danger">
                        {errorRows.length} con error
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="max-h-72 overflow-auto rounded-2xl border border-border-soft bg-card">
                  <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b border-border-soft bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                      <tr>
                        <th className="px-3.5 py-2.5">Fila</th>
                        <th className="px-3.5 py-2.5">Cliente</th>
                        <th className="px-3.5 py-2.5">Cédula · Módulo 10</th>
                        <th className="px-3.5 py-2.5">Teléfono / Ciudad</th>
                        <th className="px-3.5 py-2.5 text-right">Límite crédito</th>
                        <th className="px-3.5 py-2.5">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-soft">
                      {visibleRows.map((row) => {
                        const fullName =
                          `${row.data.firstName} ${row.data.lastName}`.trim() || '—';
                        return (
                          <tr
                            key={row.rowNumber}
                            className={
                              row.error
                                ? 'bg-state-danger-bg/40'
                                : 'transition-colors hover:bg-surface-subtle/60'
                            }
                          >
                            <td className="px-3.5 py-2.5 font-semibold text-text-muted tabular-nums">
                              #{row.rowNumber}
                            </td>
                            <td className="px-3.5 py-2.5 font-semibold text-text-primary">
                              <span className="block max-w-48 truncate" title={fullName}>
                                {fullName}
                              </span>
                              {row.data.occupation ? (
                                <span className="block max-w-48 truncate text-[11px] font-normal text-text-muted">
                                  {row.data.occupation}
                                </span>
                              ) : null}
                            </td>
                            <td className="px-3.5 py-2.5">
                              <div className="flex flex-col items-start gap-1">
                                <span className="font-medium text-text-primary tabular-nums">
                                  {row.data.identification || '—'}
                                </span>
                                <CedulaRowBadge
                                  identification={row.data.identification}
                                  warning={row.cedulaWarning}
                                />
                              </div>
                            </td>
                            <td className="px-3.5 py-2.5 text-text-secondary">
                              <span className="block tabular-nums">
                                {row.data.phone || '—'}
                              </span>
                              {row.data.city ? (
                                <span className="block max-w-36 truncate text-[11px] text-text-muted">
                                  {row.data.city}
                                </span>
                              ) : null}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-semibold text-text-primary tabular-nums">
                              {row.data.creditLimit != null
                                ? formatDop(row.data.creditLimit, { space: true, decimals: 0 })
                                : '—'}
                            </td>
                            <td className="px-3.5 py-2.5">
                              {row.error ? (
                                <span className="inline-flex items-center rounded-full bg-state-danger-bg px-2.5 py-0.5 text-[10.5px] font-semibold text-state-danger ring-1 ring-inset ring-state-danger/25">
                                  {row.error}
                                </span>
                              ) : row.cedulaWarning ? (
                                <span
                                  title={row.cedulaWarning}
                                  className="inline-flex items-center rounded-full bg-state-warning-bg px-2.5 py-0.5 text-[10.5px] font-semibold text-state-warning ring-1 ring-inset ring-state-warning/25"
                                >
                                  Importable con aviso
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded-full bg-state-success-bg px-2.5 py-0.5 text-[10.5px] font-semibold text-state-success ring-1 ring-inset ring-state-success/20">
                                  Listo
                                </span>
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
                      Mostrando 100 de {rows.length} filas en vista previa.
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllRows(true)}
                      className="rounded-full border border-border-soft bg-card px-3 py-1 font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary"
                    >
                      Mostrar todas las {rows.length} filas
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border-soft bg-surface-subtle/50 px-6 py-4">
            <p className="text-xs text-text-muted tabular-nums">
              {importProgress
                ? `Importando ${importProgress.processed} de ${importProgress.total} clientes...`
                : validRows.length > 0
                  ? 'Las filas con error de nombre o apellido se omiten automáticamente.'
                  : 'Selecciona un archivo para previsualizar los clientes antes de guardar.'}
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
                  : `Importar ${validRows.length} ${validRows.length === 1 ? 'cliente' : 'clientes'}`}
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
