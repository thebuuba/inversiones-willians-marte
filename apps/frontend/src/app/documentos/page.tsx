'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle, Download, FileCheck, FileSpreadsheet, FileText, FolderOpen,
  Image as ImageIcon, LayoutGrid, List, Plus, ReceiptText,
  RefreshCw, Search, ShieldCheck, Trash2, Upload, X,
} from 'lucide-react';
import type { DocumentItem } from '@inversiones/shared';
import { createDocument, deleteDocument, downloadDocument, getDocuments } from '@/lib/api/documents';
import { fetchClientCache, readClientCache, invalidateClientCache } from '@/lib/client-cache';
import { useCacheRevalidationVersion } from '@/lib/use-client-cache';
import { invalidateAfterDocumentMutation } from '@/lib/cache-invalidation';
import { appendDocumentUploadFiles } from '@/lib/document-image-processing';
import { Card } from '@/components/ui/card';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { polymetInputClass } from '@/components/ui/polymet-form-primitives';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';

const categoryLabels: Record<string, string> = {
  all: 'Todos los archivos', identificacion: 'Identificación', contrato: 'Contratos',
  comprobante: 'Comprobantes', estado_cuenta: 'Estado de cuenta', general: 'General',
  image: 'Imagen', spreadsheet: 'Hoja de cálculo',
};

const categoryTones: Record<string, string> = {
  all: 'bg-primary-soft text-primary',
  general: 'bg-primary-soft text-primary',
  identificacion: 'bg-violet-500/12 text-violet-600 dark:text-violet-300',
  contrato: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  comprobante: 'bg-amber-400/20 text-amber-800 dark:text-amber-300',
  estado_cuenta: 'bg-state-info-bg text-state-info',
  image: 'bg-state-info-bg text-state-info',
  spreadsheet: 'bg-state-success-bg text-state-success',
};

const quickCategories = [
  { category: 'all', Icon: FolderOpen },
  { category: 'identificacion', Icon: FileText },
  { category: 'contrato', Icon: FileCheck },
  { category: 'comprobante', Icon: ReceiptText },
];
const uploadCategories = ['general', 'identificacion', 'contrato', 'comprobante', 'estado_cuenta'];
const fileAccept = '.pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp';
const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card';

function isImageDocument(doc: DocumentItem) {
  return doc.mimeType?.startsWith('image/') || doc.category === 'image';
}

function formatFileSize(bytes?: number | null) {
  if (bytes == null) return 'Tamaño no disponible';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function documentVisual(doc: DocumentItem) {
  if (isImageDocument(doc)) return { Icon: ImageIcon, type: 'IMG' };
  if (/\.pdf$/i.test(doc.name) || doc.mimeType === 'application/pdf') return { Icon: FileText, type: 'PDF' };
  if (doc.category === 'spreadsheet' || /\.xlsx?$/i.test(doc.name) || /spreadsheet|excel/i.test(doc.mimeType ?? '')) {
    return { Icon: FileSpreadsheet, type: 'XLS' };
  }
  return { Icon: FileText, type: 'DOC' };
}

function documentDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Fecha no disponible' : date.toLocaleDateString('es-DO');
}

// Native dialogs provide focus containment, Escape handling and focus restoration.
function VaultModal({ title, busy = false, onClose, children }: {
  title: string; busy?: boolean; onClose: () => void; children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-label={title}
      aria-modal="true"
      aria-busy={busy}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none items-center justify-center overflow-hidden border-0 bg-slate-950/45 p-4 text-text-primary backdrop-blur-xs backdrop:bg-transparent open:flex"
      onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
    >
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-[20px] border border-border-soft bg-card shadow-modal">
        {children}
      </div>
    </dialog>
  );
}

function UploadModal({ onClose, onUploaded }: { onClose: () => void; onUploaded: () => void }) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('general');
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  function selectFile(selected?: File) {
    if (uploading || !selected) return;
    if (!/\.(pdf|docx?|xlsx?|png|jpe?g|webp)$/i.test(selected.name)) {
      setUploadError('Elige un PDF, una imagen o un documento de oficina compatible.');
      return;
    }
    setFile(selected);
    setUploadError('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file || uploading) return;
    setUploading(true);
    setUploadError('');
    try {
      const fd = new FormData();
      await appendDocumentUploadFiles(fd, file);
      fd.append('name', name.trim() || file.name);
      fd.append('category', category);
      await createDocument(fd);
      invalidateAfterDocumentMutation();
      onUploaded();
      onClose();
    } catch {
      setUploadError('No pudimos subir el archivo. Verifica el formato y tamaño e intenta de nuevo.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <VaultModal title="Subir documento" busy={uploading} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="iwm-client-hero-gradient flex items-center justify-between gap-4 p-6 text-white">
          <div>
            <h2 className="text-[15px] font-bold">Subir documento</h2>
            <p className="mt-1 text-xs text-white/80">Un nuevo archivo para tu bóveda</p>
          </div>
          <button type="button" aria-label="Cerrar modal" disabled={uploading} onClick={onClose}
            className={`flex size-10 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 hover:bg-white/20 disabled:opacity-50 ${focusRing}`}>
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="space-y-5 p-6">
          {uploadError && <p role="alert" className="rounded-2xl bg-state-danger-bg p-3 text-sm text-state-danger">{uploadError}</p>}
          <div
            data-testid="upload-dropzone"
            className={`rounded-2xl border-2 border-dashed p-5 text-center transition ${dragging ? 'border-primary bg-primary-soft' : 'border-primary-border bg-surface-subtle/60'}`}
            onDragOver={(e) => { e.preventDefault(); if (!uploading) setDragging(true); }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
            onDrop={(e) => { e.preventDefault(); setDragging(false); selectFile(e.dataTransfer.files[0]); }}
          >
            <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
              <Upload className="size-5" aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-bold">Arrastra tu archivo aquí</p>
            <p className="mt-1 text-xs text-text-muted">PDF, DOC, XLS, PNG, JPG o WEBP</p>
            <button type="button" disabled={uploading} onClick={() => fileInputRef.current?.click()}
              className={`mt-3 rounded-full bg-card px-4 py-2 text-xs font-bold text-primary shadow-sm hover:bg-primary-soft disabled:opacity-50 ${focusRing}`}>
              {file ? 'Cambiar archivo' : 'Seleccionar archivo'}
            </button>
            <input ref={fileInputRef} type="file" accept={fileAccept} className="hidden" disabled={uploading}
              aria-label="Seleccionar archivo" onChange={(e) => { selectFile(e.target.files?.[0]); e.target.value = ''; }} />
            {file && (
              <div role="status" className="mt-4 flex min-w-0 items-center gap-2 rounded-2xl border border-primary-border bg-card p-3 text-left">
                <FileCheck className="size-5 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-xs font-semibold" title={file.name}>{file.name}</span>
                <span className="shrink-0 text-xs text-text-muted tabular-nums">{formatFileSize(file.size)}</span>
              </div>
            )}
          </div>
          <div>
            <label htmlFor="doc-name" className="mb-2 block text-xs font-semibold">Nombre del documento</label>
            <input id="doc-name" className={polymetInputClass} value={name} disabled={uploading}
              placeholder={file?.name ?? 'Ej. Contrato de préstamo'} onChange={(e) => setName(e.target.value)} />
          </div>
          <fieldset disabled={uploading}>
            <legend className="mb-2 text-xs font-semibold">Categoría</legend>
            <div className="flex flex-wrap gap-2" aria-label="Categoría del documento">
              {uploadCategories.map((cat) => (
                <button key={cat} type="button" aria-pressed={category === cat} onClick={() => setCategory(cat)}
                  className={`rounded-full px-3.5 py-2 text-xs font-semibold transition ${focusRing} ${category === cat ? 'bg-primary text-text-inverse shadow-action' : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary'}`}>
                  {categoryLabels[cat]}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="flex gap-3 border-t border-border-soft pt-5">
            <button type="button" onClick={onClose} disabled={uploading}
              className={`h-11 flex-1 rounded-full border border-border-soft text-sm font-semibold text-text-secondary hover:bg-surface-subtle disabled:opacity-50 ${focusRing}`}>Cancelar</button>
            <button type="submit" disabled={!file || uploading}
              className={`inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-text-inverse shadow-action hover:bg-primary-hover disabled:opacity-50 ${focusRing}`}>
              <Upload className="size-4" aria-hidden="true" />{uploading ? 'Subiendo…' : 'Subir archivo'}
            </button>
          </div>
        </div>
      </form>
    </VaultModal>
  );
}

export default function DocumentosPage() {
  const [documents, setDocuments] = useState<DocumentItem[]>(
    () => readClientCache<DocumentItem[]>('documents:all')?.data ?? [],
  );
  const [hasLoaded, setHasLoaded] = useState(() => Boolean(readClientCache('documents:all')));
  const [loading, setLoading] = useState(() => !readClientCache('documents:all'));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [showUpload, setShowUpload] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<DocumentItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const [downloading, setDownloading] = useState<Set<string>>(new Set());
  const [feedback, setFeedback] = useState('');
  const requestVersion = useRef(0);
  const cacheVersion = useCacheRevalidationVersion('documents:all');

  useShortcutAction('new', () => setShowUpload(true), { enabled: !showUpload && !pendingDelete });

  async function reload() {
    const version = ++requestVersion.current;
    setRefreshing(true);
    if (!hasLoaded) setLoading(true);
    invalidateClientCache('documents:all');
    setError('');
    try {
      const list = await fetchClientCache('documents:all', () => getDocuments(), 300_000);
      if (version === requestVersion.current) {
        setDocuments(list);
        setHasLoaded(true);
      }
    } catch {
      if (version === requestVersion.current) setError('No pudimos cargar los documentos.');
    } finally {
      if (version === requestVersion.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }

  useEffect(() => {
    const version = ++requestVersion.current;
    const cached = readClientCache<DocumentItem[]>('documents:all');
    if (cached) {
      queueMicrotask(() => {
        if (version !== requestVersion.current) return;
        setDocuments(cached.data);
        setHasLoaded(true);
        setLoading(false);
      });
      if (!cached.stale) return () => { requestVersion.current += 1; };
    }
    fetchClientCache('documents:all', () => getDocuments(), 300_000)
      .then((list) => {
        if (version === requestVersion.current) {
          setDocuments(list);
          setHasLoaded(true);
        }
      })
      .catch(() => { if (version === requestVersion.current) setError('No pudimos cargar los documentos.'); })
      .finally(() => { if (version === requestVersion.current) setLoading(false); });
    return () => { requestVersion.current += 1; };
  }, [cacheVersion]);

  async function confirmDelete() {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    setDeleteError('');
    setFeedback('');
    try {
      await deleteDocument(pendingDelete.id);
      invalidateAfterDocumentMutation();
      setPendingDelete(null);
      setFeedback('Documento eliminado correctamente.');
      await reload();
    } catch {
      setDeleteError('No pudimos eliminar el documento seleccionado. Intenta de nuevo.');
    } finally {
      setDeleting(false);
    }
  }

  async function handleDownload(doc: DocumentItem) {
    if (downloading.has(doc.id)) return;
    setDownloadError('');
    setDownloading((current) => new Set(current).add(doc.id));
    try {
      await downloadDocument(doc.id, doc.name);
    } catch {
      setDownloadError(`No pudimos descargar «${doc.name}». Intenta de nuevo desde el documento.`);
    } finally {
      setDownloading((current) => { const next = new Set(current); next.delete(doc.id); return next; });
    }
  }

  const categories = useMemo(() => [...new Set([
    'estado_cuenta', 'general', 'image', 'spreadsheet',
    ...documents.map((doc) => doc.category).filter(Boolean),
  ])].filter((cat) => !quickCategories.some(({ category }) => category === cat)), [documents]);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('es-DO');
    return documents.filter((doc) => {
      if (selectedCategory !== 'all' && doc.category !== selectedCategory) return false;
      return !q || `${doc.name} ${doc.category ?? ''} ${categoryLabels[doc.category] ?? ''}`.toLocaleLowerCase('es-DO').includes(q);
    });
  }, [documents, query, selectedCategory]);

  const imageCount = documents.filter(isImageDocument).length;
  const heroStats = [
    { label: 'Total archivos', value: documents.length, Icon: FolderOpen },
    { label: 'Imágenes', value: imageCount, Icon: ImageIcon },
    { label: 'PDFs/Docs', value: documents.length - imageCount, Icon: FileText },
    { label: 'Categorías activas', value: new Set(documents.map((doc) => doc.category).filter(Boolean)).size, Icon: ShieldCheck },
  ];

  function documentActions(doc: DocumentItem) {
    return (
      <>
        <button type="button" aria-label={`Descargar ${doc.name}`} disabled={!doc.fileUrl || downloading.has(doc.id)}
          onClick={() => void handleDownload(doc)}
          className={`inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-full bg-primary-soft px-3 text-xs font-bold text-primary transition hover:bg-primary hover:text-white disabled:opacity-50 ${focusRing}`}>
          <Download className="size-3.5" aria-hidden="true" />{downloading.has(doc.id) ? 'Descargando…' : 'Descargar'}
        </button>
        <button type="button" aria-label={`Eliminar ${doc.name}`} onClick={() => { setDeleteError(''); setPendingDelete(doc); }}
          className={`flex size-9 shrink-0 items-center justify-center rounded-full text-text-muted transition hover:bg-state-danger-bg hover:text-state-danger ${focusRing}`}>
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </>
    );
  }

  return (
    <div className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6">
      {showUpload && <UploadModal onClose={() => setShowUpload(false)} onUploaded={() => { setFeedback('Documento subido correctamente.'); void reload(); }} />}
      {pendingDelete && (
        <VaultModal title="Confirmar eliminación" busy={deleting} onClose={() => setPendingDelete(null)}>
          <div className="p-6">
            <span className="flex size-12 items-center justify-center rounded-full bg-state-danger-bg text-state-danger"><Trash2 className="size-5" aria-hidden="true" /></span>
            <h2 className="mt-4 text-[15px] font-bold">Eliminar documento</h2>
            <p className="mt-2 break-words text-sm text-text-secondary">¿Seguro que deseas eliminar <strong className="text-text-primary">{pendingDelete.name}</strong>? Esta acción no se puede deshacer.</p>
            {deleteError && <p role="alert" className="mt-3 rounded-2xl bg-state-danger-bg p-3 text-sm text-state-danger">{deleteError}</p>}
            <div className="mt-5 flex gap-3">
              <button type="button" disabled={deleting} onClick={() => setPendingDelete(null)}
                className={`h-11 flex-1 rounded-full border border-border-soft bg-surface-subtle text-sm font-semibold text-text-secondary disabled:opacity-50 ${focusRing}`}>Cancelar</button>
              <button type="button" disabled={deleting} onClick={() => void confirmDelete()}
                className={`h-11 flex-1 rounded-full bg-state-danger text-sm font-bold text-text-inverse hover:opacity-90 disabled:opacity-50 ${focusRing}`}>{deleting ? 'Eliminando…' : 'Eliminar'}</button>
            </div>
          </div>
        </VaultModal>
      )}

      <section aria-label="Resumen de documentos" className="iwm-client-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-24 size-72 rounded-full border border-white/10 bg-white/5" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-bold tracking-tight">Documentos</h1>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => void reload()} disabled={loading || refreshing}
              className={`inline-flex h-11 items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 text-sm font-semibold backdrop-blur-md hover:bg-white/20 disabled:opacity-50 ${focusRing}`}>
              <RefreshCw className={`size-4 ${loading || refreshing ? 'motion-safe:animate-spin' : ''}`} aria-hidden="true" />Actualizar
            </button>
            <button type="button" onClick={() => setShowUpload(true)}
              className={`inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-bold text-primary shadow-sm hover:bg-white/90 dark:text-brand-800 ${focusRing}`}>
              <Plus className="size-4" aria-hidden="true" />Subir documento
              <ShortcutBadge keys={['N']} tone="soft" />
            </button>
          </div>
        </div>
        <dl className="relative mt-5 grid grid-cols-2 gap-4 border-t border-white/15 pt-4 lg:grid-cols-4">
          {heroStats.map(({ label, value, Icon }) => (
            <div key={label} className="flex items-center gap-3">
              <span className="hidden size-10 shrink-0 items-center justify-center rounded-full bg-white/10 sm:flex"><Icon className="size-4" aria-hidden="true" /></span>
              <div>
                <dt className="text-xs font-medium text-white/80">{label}</dt>
                <dd className="mt-1 text-2xl font-bold tabular-nums">
                  {loading ? <SkeletonBone aria-label="Cargando" className="block h-8 w-12 rounded-xl bg-white/20" /> : error ? <span aria-label="No disponible">—</span> : value}
                </dd>
              </div>
            </div>
          ))}
        </dl>
      </section>

      <section aria-label="Accesos por categoría" className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {quickCategories.map(({ category: cat, Icon }) => (
          <Card key={cat} className={`relative rounded-panel border bg-card p-4 shadow-card ${selectedCategory === cat ? 'border-primary ring-2 ring-primary/15' : 'border-border-soft/70'}`}>
            <button type="button" aria-pressed={selectedCategory === cat} onClick={() => setSelectedCategory(cat)}
              className={`flex w-full flex-wrap items-center gap-3 rounded-full text-left after:absolute after:inset-0 after:rounded-panel ${focusRing}`}>
              <span className={`flex size-11 shrink-0 items-center justify-center rounded-full ${categoryTones[cat]}`}><Icon className="size-5" aria-hidden="true" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-bold sm:text-sm">{categoryLabels[cat]}</span>
                <span className="mt-1 block text-lg font-bold tabular-nums">
                  {loading ? <SkeletonBone aria-label="Cargando" className="block h-6 w-10 rounded-full" /> : error ? <span aria-label="No disponible">—</span> : cat === 'all' ? documents.length : documents.filter((doc) => doc.category === cat).length}
                </span>
              </span>
            </button>
          </Card>
        ))}
      </section>

      <section aria-label="Bóveda de documentos" className="overflow-hidden rounded-panel border border-border-soft/70 bg-card shadow-card dark:ring-1 dark:ring-white/5">
        <div className="flex flex-wrap items-center gap-3 border-b border-border-soft/80 p-5">
          <h2 className="sr-only">Bóveda de documentos</h2>
          <div className="flex h-11 min-w-0 basis-full items-center gap-2 rounded-full bg-surface-subtle px-4 focus-within:ring-2 focus-within:ring-primary/30 lg:basis-64 lg:flex-1">
            <Search className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
            <input type="search" data-shortcut-search="true" aria-label="Buscar documentos" placeholder="Buscar por nombre o categoría…" value={query} onChange={(e) => setQuery(e.target.value)}
              className="min-w-0 flex-1 bg-transparent text-sm text-text-primary outline-none placeholder:text-text-muted" />
            {query ? <button type="button" aria-label="Limpiar búsqueda" onClick={() => setQuery('')}
              className={`flex size-7 items-center justify-center rounded-full text-text-muted hover:text-primary ${focusRing}`}><X className="size-3.5" aria-hidden="true" /></button>
              : <ShortcutBadge keys={['/']} tone="input" className="hidden lg:inline-flex" />}
          </div>
          <div className="flex flex-wrap gap-1.5" aria-label="Más categorías">
            {categories.map((cat) => (
              <button key={cat} type="button" aria-pressed={selectedCategory === cat} onClick={() => setSelectedCategory(cat)}
                className={`rounded-full px-3 py-2 text-xs font-semibold transition ${focusRing} ${selectedCategory === cat ? 'bg-primary text-text-inverse shadow-action' : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary'}`}>{categoryLabels[cat] ?? cat}</button>
            ))}
          </div>
          <div role="group" aria-label="Vista de documentos" className="flex shrink-0 gap-1 rounded-full bg-surface-subtle p-1">
            <button type="button" aria-pressed={viewMode === 'grid'} onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold ${focusRing} ${viewMode === 'grid' ? 'bg-primary text-text-inverse shadow-action' : 'text-text-secondary hover:text-primary'}`}><LayoutGrid className="size-4" aria-hidden="true" />Cuadrícula</button>
            <button type="button" aria-pressed={viewMode === 'list'} onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold ${focusRing} ${viewMode === 'list' ? 'bg-primary text-text-inverse shadow-action' : 'text-text-secondary hover:text-primary'}`}><List className="size-4" aria-hidden="true" />Lista</button>
          </div>
        </div>

        {feedback && <div role="status" className="mx-5 mt-4 flex items-center justify-between gap-3 rounded-2xl bg-primary-soft px-4 py-3 text-xs font-semibold text-primary">
          {feedback}<button type="button" aria-label="Cerrar aviso" onClick={() => setFeedback('')}
            className={`flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-primary/10 ${focusRing}`}><X className="size-4" aria-hidden="true" /></button>
        </div>}
        {downloadError && <p role="alert" className="mx-5 mt-4 rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger">{downloadError}</p>}

        {loading ? (
          <div aria-busy="true" aria-label="Cargando documentos" className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }, (_, index) => <SkeletonBone key={index} className="h-48 rounded-2xl" />)}
          </div>
        ) : error ? (
          <div role="alert" className="m-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-state-danger-bg p-5 text-sm text-state-danger">
            <span className="flex items-center gap-2"><AlertTriangle className="size-5" aria-hidden="true" />{error}</span>
            <button type="button" onClick={() => void reload()} className={`inline-flex items-center gap-2 rounded-full bg-state-danger px-4 py-2 text-xs font-bold text-text-inverse ${focusRing}`}><RefreshCw className="size-4" aria-hidden="true" />Reintentar</button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary-soft text-primary"><FolderOpen className="size-7" aria-hidden="true" /></span>
            <h3 className="mt-4 text-sm font-bold">{documents.length === 0 ? 'Aún no hay documentos cargados' : 'Sin resultados para este filtro'}</h3>
            <p className="mt-2 text-xs text-text-muted">{documents.length === 0 ? 'Sube contratos, cédulas o comprobantes para tenerlos centralizados.' : 'Prueba con otro término o limpia el filtro de categoría.'}</p>
            {documents.length > 0 && <button type="button" onClick={() => { setQuery(''); setSelectedCategory('all'); }}
              className={`mt-4 rounded-full bg-primary-soft px-4 py-2 text-xs font-bold text-primary ${focusRing}`}>Limpiar filtros</button>}
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map((doc) => {
              const { Icon, type } = documentVisual(doc);
              return (
                <article key={doc.id} className="min-w-0 rounded-2xl border border-border-soft/80 bg-surface-subtle/40 p-4 transition hover:border-primary/40 hover:bg-card hover:shadow-card">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`flex size-11 shrink-0 items-center justify-center rounded-full ${categoryTones[doc.category] ?? categoryTones.general}`}><Icon className="size-5" aria-hidden="true" /></span>
                    <span className="rounded-full border border-border-soft bg-card px-2 py-1 text-xs font-bold uppercase text-text-secondary">{type}</span>
                    <span className="min-w-0 truncate rounded-full bg-card px-2 py-1 text-xs font-semibold text-text-secondary" title={categoryLabels[doc.category] ?? doc.category}>{categoryLabels[doc.category] ?? doc.category}</span>
                  </div>
                  <h3 className="mt-4 truncate text-sm font-bold" title={doc.name}>{doc.name}</h3>
                  <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-muted tabular-nums"><span>{formatFileSize(doc.fileSize)}</span><span aria-hidden="true">·</span><span>{documentDate(doc.createdAt)}</span></p>
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-border-soft/70 pt-3">{documentActions(doc)}</div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="max-h-[65dvh] overflow-y-auto" role="table" aria-label="Lista de documentos">
            <div role="row" className="sticky top-0 z-10 hidden gap-3 border-b border-border-soft bg-card px-5 py-3 text-xs font-semibold text-text-muted md:grid md:grid-cols-[minmax(0,1.6fr)_150px_100px_120px_auto]">
              {['Documento', 'Categoría', 'Tamaño', 'Fecha', 'Acciones'].map((label) => <span key={label} role="columnheader">{label}</span>)}
            </div>
            {filtered.map((doc) => {
              const { Icon } = documentVisual(doc);
              return (
                <div key={doc.id} role="row" className="grid items-center gap-3 border-b border-border-soft/70 px-5 py-3.5 last:border-0 hover:bg-surface-subtle/40 md:grid md:grid-cols-[minmax(0,1.6fr)_150px_100px_120px_auto]">
                  <div role="cell" className="flex min-w-0 items-center gap-3"><span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${categoryTones[doc.category] ?? categoryTones.general}`}><Icon className="size-4" aria-hidden="true" /></span><span className="truncate text-sm font-bold" title={doc.name}>{doc.name}</span></div>
                  <span role="cell" className="truncate text-xs text-text-secondary">{categoryLabels[doc.category] ?? doc.category}</span>
                  <span role="cell" className="text-xs text-text-muted tabular-nums">{formatFileSize(doc.fileSize)}</span>
                  <span role="cell" className="text-xs text-text-muted tabular-nums">{documentDate(doc.createdAt)}</span>
                  <div role="cell" className="flex items-center gap-2">{documentActions(doc)}</div>
                </div>
              );
            })}
          </div>
        )}
        {!loading && !error && <p role="status" className="border-t border-border-soft/70 px-5 py-3 text-xs text-text-muted tabular-nums">{filtered.length} de {documents.length} archivos</p>}
      </section>
    </div>
  );
}
