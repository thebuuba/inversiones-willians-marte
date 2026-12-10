'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  createDocument,
  deleteDocument,
  downloadDocument,
  getDocuments,
} from '@/lib/api/documents';
import type { DocumentItem } from '@inversiones/shared';
import { appendDocumentUploadFiles } from '@/lib/document-image-processing';
import { Card } from '@/components/ui/card';
import { PanelHeader } from '@/components/ui/panel-header';

const categoryLabels: Record<string, string> = {
  all: 'Todos',
  general: 'General',
  identificacion: 'Identificación',
  contrato: 'Contrato',
  comprobante: 'Comprobante',
  estado_cuenta: 'Estado de cuenta',
  image: 'Imagen',
  spreadsheet: 'Hoja de cálculo',
};

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  image: ImageIcon,
  spreadsheet: FileSpreadsheet,
  general: FileText,
};

function formatFileSize(bytes?: number | null) {
  if (!bytes) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function UploadModal({
  open,
  onClose,
  onUploaded,
}: {
  open: boolean;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('general');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setUploadError('');
    setUploading(true);
    try {
      const fd = new FormData();
      await appendDocumentUploadFiles(fd, file);
      fd.append('name', name.trim() || file.name);
      fd.append('category', category);
      await createDocument(fd);
      onUploaded();
      onClose();
      setName('');
      setCategory('general');
      setFile(null);
    } catch {
      setUploadError('No pudimos subir el archivo. Verifica el formato y tamaño e intenta de nuevo.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Subir documento"
    >
      <form
        className="w-full max-w-lg rounded-[20px] border border-border-soft bg-card p-6 shadow-modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-text-primary">Subir documento</h2>
            <p className="mt-0.5 text-xs text-text-muted">PDF, imágenes o documentos de oficina</p>
          </div>
          <button
            aria-label="Cerrar modal"
            onClick={onClose}
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-border-soft bg-surface-subtle text-text-secondary transition hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {uploadError ? (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-danger/30 bg-danger-bg px-3.5 py-2.5 text-xs font-semibold text-danger"
          >
            {uploadError}
          </div>
        ) : null}

        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-text-primary">Archivo</label>
            <button
              type="button"
              className="flex w-full cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-border-strong-ui bg-surface-subtle px-4 py-4 text-left text-sm text-text-secondary transition hover:border-primary"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate font-medium text-text-primary">
                {file ? `${file.name} (${formatFileSize(file.size)})` : 'Haz clic para seleccionar un archivo'}
              </span>
            </button>
            <input
              ref={fileInputRef}
              accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              type="file"
            />
          </div>

          <div>
            <label htmlFor="doc-name" className="mb-1.5 block text-xs font-semibold text-text-primary">
              Nombre
            </label>
            <input
              id="doc-name"
              className="h-10 w-full rounded-xl border border-border-strong-ui bg-card px-3.5 text-sm text-text-primary outline-none transition focus:border-primary focus:ring-2 focus:ring-primary-soft"
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Contrato préstamo #45"
              value={name}
            />
          </div>

          <div>
            <label htmlFor="doc-cat" className="mb-1.5 block text-xs font-semibold text-text-primary">
              Categoría
            </label>
            <select
              id="doc-cat"
              className="h-10 w-full rounded-xl border border-border-strong-ui bg-card px-3.5 text-sm text-text-primary outline-none transition focus:border-primary focus:ring-2 focus:ring-primary-soft"
              onChange={(e) => setCategory(e.target.value)}
              value={category}
            >
              <option value="general">General</option>
              <option value="identificacion">Identificación</option>
              <option value="contrato">Contrato</option>
              <option value="comprobante">Comprobante</option>
              <option value="estado_cuenta">Estado de cuenta</option>
            </select>
          </div>
        </div>

        <div className="mt-6 flex gap-2.5">
          <button
            className="h-10 flex-1 rounded-xl border border-border-soft bg-surface-subtle text-sm font-semibold text-text-secondary transition hover:text-text-primary"
            onClick={onClose}
            type="button"
          >
            Cancelar
          </button>
          <button
            className="h-10 flex-1 rounded-xl bg-text-primary text-sm font-semibold text-text-inverse transition hover:opacity-90 disabled:opacity-50"
            disabled={!file || uploading}
            type="submit"
          >
            {uploading ? 'Subiendo...' : 'Subir archivo'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function DocumentosPage() {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [showUpload, setShowUpload] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<DocumentItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState('');

  async function reload() {
    setLoading(true);
    setError('');
    try {
      setDocuments(await getDocuments());
    } catch {
      setError('No pudimos cargar los documentos.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    getDocuments()
      .then((list) => {
        if (active) setDocuments(list);
      })
      .catch(() => {
        if (active) setError('No pudimos cargar los documentos.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    setFeedback('');
    try {
      await deleteDocument(pendingDelete.id);
      setPendingDelete(null);
      setFeedback('Documento eliminado correctamente.');
      await reload();
    } catch {
      setError('No pudimos eliminar el documento seleccionado.');
    } finally {
      setDeleting(false);
    }
  }

  const categories = useMemo(() => {
    const found = new Set<string>(['all']);
    for (const doc of documents) {
      if (doc.category) found.add(doc.category);
    }
    return [...found];
  }, [documents]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return documents.filter((doc) => {
      if (selectedCategory !== 'all' && doc.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        doc.name.toLowerCase().includes(q) ||
        (doc.category ?? '').toLowerCase().includes(q)
      );
    });
  }, [documents, query, selectedCategory]);

  const totalSizeKb = useMemo(
    () => documents.reduce((sum, doc) => sum + (doc.fileSize ?? 0), 0),
    [documents],
  );

  return (
    <div className="min-h-screen w-full space-y-4 bg-page px-4 pb-10 pt-2 text-text-primary sm:px-6">
      <UploadModal
        open={showUpload}
        onClose={() => setShowUpload(false)}
        onUploaded={() => {
          setFeedback('Documento subido correctamente.');
          void reload();
        }}
      />

      {pendingDelete ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
          onClick={() => !deleting && setPendingDelete(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar eliminación"
        >
          <div
            className="w-full max-w-sm rounded-[20px] border border-border-soft bg-card p-6 shadow-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-bold text-text-primary">Eliminar documento</h2>
            <p className="mt-2 text-sm text-text-secondary">
              ¿Seguro que deseas eliminar <strong className="text-text-primary">{pendingDelete.name}</strong>? Esta acción no se puede deshacer.
            </p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
                className="h-10 flex-1 rounded-xl border border-border-soft bg-surface-subtle text-sm font-semibold text-text-secondary hover:text-text-primary"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="h-10 flex-1 rounded-xl bg-state-danger text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {deleting ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <PanelHeader
        eyebrow="Gestión documental"
        title="Documentos"
        description="Contratos, identificaciones y comprobantes organizados por categoría."
        actions={
          <button
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse transition hover:opacity-90"
            onClick={() => setShowUpload(true)}
            type="button"
          >
            <Plus className="h-4 w-4" />
            Subir documento
          </button>
        }
      />

      {feedback ? (
        <div
          role="status"
          className="flex items-center justify-between rounded-2xl border border-primary-border bg-primary-soft px-4 py-3 text-xs font-semibold text-primary"
        >
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} aria-label="Cerrar aviso">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/30 bg-danger-bg px-4 py-3 text-xs font-semibold text-danger"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => void reload()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-danger px-3 text-xs font-semibold text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reintentar
          </button>
        </div>
      ) : null}

      {/* Summary strip */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-text-muted">Total archivos</p>
          <p className="mt-1 text-[22px] font-bold tracking-[-0.025em] text-text-primary tabular-nums">
            {documents.length}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-text-muted">Resultados visibles</p>
          <p className="mt-1 text-[22px] font-bold tracking-[-0.025em] text-text-primary tabular-nums">
            {filtered.length}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-text-muted">Espacio ocupado</p>
          <p className="mt-1 text-[22px] font-bold tracking-[-0.025em] text-text-primary tabular-nums">
            {formatFileSize(totalSizeKb) || '0 KB'}
          </p>
        </Card>
      </div>

      {/* Filter & Search Bar */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex h-10 flex-1 items-center gap-2.5 rounded-xl border border-border-soft bg-surface-subtle px-3.5 focus-within:border-border-strong-ui focus-within:bg-card">
            <Search className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
            <input
              aria-label="Buscar documentos"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nombre o categoría..."
              className="min-w-0 flex-1 bg-transparent text-sm font-medium text-text-primary outline-none placeholder:text-text-muted"
            />
            {query ? (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => setQuery('')}
                className="text-text-muted hover:text-text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-text-primary text-text-inverse'
                      : 'border border-border-soft bg-surface-subtle text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {categoryLabels[cat] ?? cat}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Document Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-[20px] border border-border-soft bg-card"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="px-6 py-12 text-center">
          <FileText className="mx-auto h-9 w-9 text-text-muted" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-text-primary">
            {documents.length === 0
              ? 'Aún no hay documentos cargados'
              : 'Sin resultados para este filtro'}
          </p>
          <p className="mt-1 text-xs text-text-muted">
            {documents.length === 0
              ? 'Sube contratos, cédulas o comprobantes para tenerlos centralizados.'
              : 'Prueba con otro término o limpia el filtro de categoría.'}
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((doc) => {
            const Icon = iconMap[doc.category] ?? FileText;
            return (
              <Card
                key={doc.id}
                className="flex items-center gap-3.5 p-4 transition hover:border-border-strong-ui"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                  <Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-text-primary">{doc.name}</p>
                  <p className="mt-0.5 truncate text-xs text-text-muted tabular-nums">
                    {categoryLabels[doc.category] ?? doc.category}
                    {doc.fileSize ? ` · ${formatFileSize(doc.fileSize)}` : ''}
                    {' · '}
                    {new Date(doc.createdAt).toLocaleDateString('es-DO')}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {doc.fileUrl ? (
                    <button
                      aria-label={`Descargar ${doc.name}`}
                      type="button"
                      onClick={() => void downloadDocument(doc.id, doc.name)}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-border-soft bg-surface-subtle text-text-secondary transition hover:bg-card hover:text-text-primary"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                  ) : null}
                  <button
                    aria-label={`Eliminar ${doc.name}`}
                    type="button"
                    onClick={() => setPendingDelete(doc)}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-border-soft bg-surface-subtle text-text-secondary transition hover:border-danger/30 hover:bg-state-danger-bg hover:text-state-danger"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
