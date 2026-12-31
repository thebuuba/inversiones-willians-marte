import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const pageUrl = new URL('../../app/documentos/page.tsx', import.meta.url);
const bytes = readFileSync(pageUrl);
const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);

function section(label: string) {
  const start = source.indexOf(`<section aria-label="${label}"`);
  assert.ok(start >= 0, `Missing section: ${label}`);
  const end = source.indexOf('</section>', start);
  assert.ok(end > start, `Unclosed section: ${label}`);
  return source.slice(start, end);
}

test('vault has three ordered full-width bands with luminous hero KPIs', () => {
  const labels = ['Resumen de documentos', 'Accesos por categoría', 'Bóveda de documentos'];
  const positions = labels.map((label) => source.indexOf(`<section aria-label="${label}"`));
  assert.ok(positions.every((position, index) => position >= 0 && (index === 0 || position > positions[index - 1])));
  assert.equal([...source.matchAll(/<section\b/g)].length, 3);

  const hero = section(labels[0]);
  for (const token of ['iwm-client-hero-gradient', 'rounded-panel', 'overflow-hidden', 'shadow-teal-900/20']) {
    assert.ok(hero.includes(token), token);
  }
  assert.match(hero, /<h1\b[^>]*>Documentos<\/h1>/);
  assert.match(hero, /mt-5 grid grid-cols-2[^"]*border-t border-white\/15 pt-4 lg:grid-cols-4/);
  assert.match(hero, /onClick=\{\(\) => void reload\(\)\}/);
  assert.match(hero, /onClick=\{\(\) => setShowUpload\(true\)\}/);
  for (const label of ['Total archivos', 'Imágenes', 'PDFs/Docs', 'Categorías activas']) {
    assert.ok(source.includes(`label: '${label}'`), label);
  }
  assert.match(hero, /loading \?[\s\S]*error \?[\s\S]*No disponible/);
});

test('quick strip maps exactly four colored medallions to real category filters and counts', () => {
  const definitions = source.slice(source.indexOf('const quickCategories = ['), source.indexOf('const uploadCategories'));
  const expected = [
    ['all', 'FolderOpen'], ['identificacion', 'FileText'],
    ['contrato', 'FileCheck'], ['comprobante', 'ReceiptText'],
  ];
  assert.equal([...definitions.matchAll(/category:/g)].length, 4);
  for (const [category, icon] of expected) {
    assert.ok(definitions.includes(`{ category: '${category}', Icon: ${icon} }`));
  }
  for (const label of ['Todos los archivos', 'Identificación', 'Contratos', 'Comprobantes']) {
    assert.ok(source.includes(`'${label}'`), label);
  }
  const strip = section('Accesos por categoría');
  for (const feature of [
    'grid grid-cols-2 gap-3.5 lg:grid-cols-4', 'quickCategories.map',
    'rounded-panel border bg-card p-4 shadow-card', 'border-primary ring-2 ring-primary/15',
    'setSelectedCategory(cat)', 'aria-pressed={selectedCategory === cat}',
    'size-11', 'categoryTones[cat]', 'tabular-nums',
    "cat === 'all' ? documents.length : documents.filter((doc) => doc.category === cat).length",
  ]) assert.ok(strip.includes(feature), feature);
});

test('explorer combines live search, extra filters and accessible Grid/List switching', () => {
  const explorer = section('Bóveda de documentos');
  assert.match(explorer, /overflow-hidden rounded-panel border border-border-soft\/70 bg-card shadow-card/);
  assert.match(explorer, /flex flex-wrap items-center gap-3 border-b border-border-soft\/80 p-5/);
  assert.match(explorer, /setQuery\(e.target.value\)/);
  assert.match(explorer, /categories.map\(\(cat\)/);
  assert.ok(source.includes("'estado_cuenta', 'general', 'image', 'spreadsheet'"));
  assert.match(source, /useState<'grid' \| 'list'>\('grid'\)/);
  for (const mode of ['grid', 'list']) {
    assert.ok(explorer.includes(`aria-pressed={viewMode === '${mode}'}`));
    assert.ok(explorer.includes(`onClick={() => setViewMode('${mode}')}`));
  }
  for (const feature of ['LayoutGrid', 'List', 'Cuadrícula', 'Lista', 'bg-action-primary text-action-foreground shadow-action']) {
    assert.ok(explorer.includes(feature), feature);
  }
});

test('grid tiles and sticky list retain document metadata and actions', () => {
  const explorer = section('Bóveda de documentos');
  const grid = explorer.slice(explorer.indexOf(") : viewMode === 'grid' ? ("));
  for (const feature of [
    'sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4', '<article key={doc.id}',
    'rounded-2xl border border-border-soft/80 bg-surface-subtle/40 p-4',
    'hover:border-primary/40 hover:bg-card hover:shadow-card',
    'title={doc.name}', '{type}', 'formatFileSize(doc.fileSize)', 'documentDate(doc.createdAt)',
    'border-t border-border-soft/70 pt-3', 'documentActions(doc)',
    'role="table"', 'role="columnheader"', 'role="cell"', 'sticky top-0',
    'md:grid-cols-[minmax(0,1.6fr)_150px_100px_120px_auto]',
  ]) assert.ok(grid.includes(feature), feature);
  for (const type of ['IMG', 'PDF', 'XLS', 'DOC']) assert.ok(source.includes(`type: '${type}'`));
  assert.match(source, /disabled=\{!doc.fileUrl \|\| downloading.has\(doc.id\)\}/);
  assert.match(source, /await downloadDocument\(doc.id, doc.name\)/);
  assert.match(source, /setPendingDelete\(doc\)/);
  assert.match(source, /setDownloadError\(/);
});

test('upload modal has real drop handling, file badge, category pills and multipart submission', () => {
  const upload = source.slice(source.indexOf('function UploadModal('), source.indexOf('export default function'));
  for (const feature of [
    '<VaultModal title="Subir documento" busy={uploading}', 'iwm-client-hero-gradient',
    'data-testid="upload-dropzone"', 'border-2 border-dashed', 'onDragOver=', 'onDragLeave=', 'onDrop=',
    'e.preventDefault()', 'selectFile(e.dataTransfer.files[0])', 'fileInputRef.current?.click()',
    'accept={fileAccept}', 'title={file.name}', 'formatFileSize(file.size)',
    '<fieldset disabled={uploading}>', 'uploadCategories.map', 'aria-pressed={category === cat}',
    'setCategory(cat)', 'appendDocumentUploadFiles(fd, file)', "fd.append('category', category)",
    "fd.append('name', name.trim() || file.name)", 'createDocument(fd)',
    'disabled={!file || uploading}', 'setUploadError(', 'role="alert"',
  ]) assert.ok(upload.includes(feature), feature);
  assert.doesNotMatch(upload, /<select\b/);
  const submit = upload.match(/<button type="submit"[\s\S]*?<\/button>/)?.[0];
  assert.ok(submit);
  assert.match(submit, /rounded-full bg-action-primary/);
});

test('centered dialogs manage focus and guard destructive or in-flight actions', () => {
  const modal = source.slice(source.indexOf('function VaultModal('), source.indexOf('function UploadModal('));
  for (const feature of [
    '<dialog', 'showModal()', 'aria-modal="true"', 'onCancel=', 'e.preventDefault()',
    'e.target === e.currentTarget && !busy', 'items-center justify-center',
    'bg-slate-950/45', 'backdrop-blur-xs', 'rounded-[20px]',
  ]) assert.ok(modal.includes(feature), feature);
  assert.match(source, /<VaultModal title="Confirmar eliminación" busy=\{deleting\}/);
  assert.match(source, /await deleteDocument\(pendingDelete.id\)/);
  assert.match(source, /onClick=\{\(\) => void confirmDelete\(\)\}/);
  assert.match(source, /setDeleteError\(/);
  assert.match(source, /disabled=\{deleting\}/);
});

test('vault preserves loading, empty and retry states without false zero counts', () => {
  const explorer = section('Bóveda de documentos');
  for (const feature of [
    'aria-busy="true"', 'Cargando documentos', 'SkeletonBone',
    'role="alert"', 'Reintentar', 'Aún no hay documentos cargados',
    'Sin resultados para este filtro', 'Limpiar filtros', 'role="status"',
  ]) assert.ok(explorer.includes(feature), feature);
  assert.match(explorer, /loading \?[\s\S]*\) : error \?[\s\S]*\) : filtered.length === 0 \?/);
  assert.match(source, /version === requestVersion.current/);
  assert.match(source, /getDocuments\(\)/);
});

test('vault uses clean UTF-8 Spanish and Polymet tokens with pill buttons', () => {
  assert.doesNotMatch(source, /#[\da-f]{3,8}\b/i);
  assert.doesNotMatch(source, /\bbg-(?:black|text-primary|surface-muted-ui)\b/);
  assert.doesNotMatch(source, /\balert\s*\(/);
  assert.doesNotMatch(source, /\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2\u20AC/);
  for (const phrase of ['Bóveda de documentos', 'Identificación', 'Cuadrícula', 'Aún no hay documentos cargados', 'Esta acción no se puede deshacer.']) {
    assert.ok(source.includes(phrase), phrase);
  }
  const buttons = [...source.matchAll(/<button\b[\s\S]*?<\/button>/g)];
  assert.ok(buttons.length > 0);
  for (const [button] of buttons) assert.match(button, /rounded-full/);
});
