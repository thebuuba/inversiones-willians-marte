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
import { polymetInputClass } from '@/components/ui/polymet-form-primitives';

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

const categoryTones: Record<string, string> = {
  general: 'bg-teal-50 text-teal-800 dark:bg-teal-400/15 dark:text-teal-300',
  identificacion: 'bg-sky-50 text-sky-800 dark:bg-sky-400/15 dark:text-sky-300',
  contrato: 'bg-violet-50 text-violet-800 dark:bg-violet-400/15 dark:text-violet-300',
  comprobante: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300',
  estado_cuenta: 'bg-amber-50 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300',
  image: 'bg-sky-50 text-sky-800 dark:bg-sky-400/15 dark:text-sky-300',
  spreadsheet: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300',
};

function isImageDocument(doc: DocumentItem) {
  return doc.mimeType?.startsWith('image/') || doc.category === 'image';
}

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Subir documento"
    >
      <form
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-[20px] bg-card p-6 shadow-modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="iwm-client-hero-gradient -mx-6 -mt-6 mb-6 flex items-center justify-between gap-4 p-6 text-white">
          <div>
            <h2 className="text-base font-bold">Subir documento</h2>
            <p className="mt-1 text-xs text-white/80">PDF, imágenes o documentos de oficina</p>
          </div>
          <button
            aria-label="Cerrar modal"
            onClick={onClose}
            type="button"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white backdrop-blur-md transition hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {uploadError ? (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-state-danger/30 bg-state-danger-bg px-3.5 py-2.5 text-xs font-semibold text-state-danger"
          >
            {uploadError}
          </div>
        ) : null}

        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-text-primary">Archivo</label>
            <button
              type="button"
              className="flex w-full cursor-pointer items-center gap-3 rounded-full border border-dashed border-primary-border bg-surface-subtle px-5 py-4 text-left text-sm text-text-secondary transition hover:border-primary hover:bg-primary-soft"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate font-medium text-text-primary tabular-nums">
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
              className={polymetInputClass}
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
              className={polymetInputClass}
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
            className="h-11 flex-1 rounded-full border border-border-soft bg-surface-subtle text-sm font-semibold text-text-secondary transition hover:bg-primary-soft hover:text-primary"
            onClick={onClose}
            type="button"
          >
            Cancelar
          </button>
          <button
            className="h-11 flex-1 rounded-full bg-primary text-sm font-bold text-text-inverse shadow-action transition hover:bg-primary-hover disabled:opacity-50"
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

  const imageCount = documents.filter(isImageDocument).length;
  const heroStats = [
    { label: 'Total archivos', value: documents.length },
    { label: 'Imágenes', value: imageCount },
    { label: 'PDFs/Docs', value: documents.length - imageCount },
    { label: 'Categorías activas', value: categories.length - 1 },
  ];

  return (
    <div className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 text-text-primary sm:px-6">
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-xs"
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
                className="h-11 flex-1 rounded-full border border-border-soft bg-surface-subtle text-sm font-semibold text-text-secondary hover:bg-primary-soft hover:text-primary"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="h-11 flex-1 rounded-full bg-state-danger text-sm font-bold text-text-inverse hover:opacity-90 disabled:opacity-50"
              >
                {deleting ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <section className="iwm-client-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-24 size-72 rounded-full border border-white/10 bg-white/5" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-bold tracking-tight">Documentos</h1>
          <div className="flex flex-wrap gap-3">
            <button
              className="inline-flex h-11 items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 text-sm font-semibold backdrop-blur-md transition hover:bg-white/20 disabled:opacity-50"
              onClick={() => void reload()}
              disabled={loading}
              type="button"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Actualizar
            </button>
            <button
              className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-bold text-primary shadow-sm transition hover:bg-white/90"
              onClick={() => setShowUpload(true)}
              type="button"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Subir documento
            </button>
          </div>
        </div>
        <dl className="relative mt-6 grid grid-cols-2 gap-4 border-t border-white/20 pt-5 sm:grid-cols-4">
          {heroStats.map(({ label, value }) => (
            <div key={label}>
              <dt className="text-xs font-medium text-white/80">{label}</dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums">
                {loading ? (
                  <span aria-label="Cargando" className="block h-8 w-12 animate-pulse rounded-xl bg-white/20" />
                ) : error ? <span aria-label="No disponible">—</span> : value}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {feedback ? (
        <div
          role="status"
          className="flex items-center justify-between rounded-2xl border border-primary-border bg-primary-soft px-4 py-3 text-xs font-semibold text-primary"
        >
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} aria-label="Cerrar aviso" className="flex size-9 items-center justify-center rounded-full hover:bg-primary/10">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-state-danger/30 bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => void reload()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-state-danger px-4 text-xs font-semibold text-text-inverse"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reintentar
          </button>
        </div>
      ) : null}

      {/* Filter & Search Bar */}
      <Card className="rounded-panel bg-card p-5 shadow-card">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-transparent bg-surface-subtle px-4 focus-within:border-primary/40 focus-within:bg-card focus-within:ring-2 focus-within:ring-primary/15">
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
                className="flex size-8 items-center justify-center rounded-full text-text-muted hover:bg-primary-soft hover:text-primary"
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
                  aria-pressed={active}
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-primary text-text-inverse shadow-action'
                      : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary'
                  }`}
                >
                  {categoryLabels[cat] ?? cat}
                </button>
              );
            })}
          </div>
        </div>
        {!loading && !error ? (
          <p className="mt-3 text-xs text-text-muted tabular-nums" role="status">
            {filtered.length} resultados · {formatFileSize(totalSizeKb) || '0 KB'} en total
          </p>
        ) : null}
      </Card>

      {/* Document Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-panel border border-border-soft bg-card shadow-card"
            />
          ))}
        </div>
      ) : error ? null : filtered.length === 0 ? (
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
            const Icon = isImageDocument(doc) ? ImageIcon : iconMap[doc.category] ?? FileText;
            return (
              <Card
                key={doc.id}
                className="flex flex-wrap items-center gap-3.5 border border-border-soft/70 p-5 transition hover:shadow-md"
              >
                <span className={`flex size-12 shrink-0 items-center justify-center rounded-full ${categoryTones[doc.category] ?? categoryTones.general}`}>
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
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:bg-primary-soft hover:text-primary"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                  ) : null}
                  <button
                    aria-label={`Eliminar ${doc.name}`}
                    type="button"
                    onClick={() => setPendingDelete(doc)}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:bg-state-danger-bg hover:text-state-danger"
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
