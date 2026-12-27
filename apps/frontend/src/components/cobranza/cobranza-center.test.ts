import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./cobranza-center.tsx', import.meta.url), 'utf8');

test('keeps Cola de cobranza mounted via CSS hidden toggle when switching to Agenda y tareas', () => {
  const centerBody = source.slice(source.indexOf('export function CobranzaCenter('));

  assert.match(
    centerBody,
    /const \[agendaMounted, setAgendaMounted\] = useState\(initialView === 'agenda'\);/,
  );
  assert.match(
    centerBody,
    /setAgendaMounted\(true\);\s*setView\('agenda'\);/,
  );
  assert.match(
    centerBody,
    /\{agendaMounted \? \(\s*<div className=\{view === 'agenda' \? undefined : 'hidden'\}>\s*<AgendaTasksPanel \/>\s*<\/div>\s*\) : null\}/,
  );
  assert.match(
    centerBody,
    /<div className=\{view === 'cola' \? 'space-y-6' : 'hidden'\}>/,
  );
  assert.doesNotMatch(
    centerBody,
    /view === 'agenda'\s*\?\s*\(?\s*<AgendaTasksPanel\s*\/>\s*\)?\s*:/,
  );
});

test('avoids eager useSmartWhatsAppUrls(allQueue) in CobranzaCenter and builds WhatsApp URL lazily on click', () => {
  const centerBody = source.slice(source.indexOf('export function CobranzaCenter('));
  const bulkModalBody = source.slice(
    source.indexOf('function BulkReminderModal('),
    source.indexOf('function EarlyAlertRow('),
  );

  assert.doesNotMatch(centerBody, /\buseSmartWhatsAppUrls\b/);
  assert.match(bulkModalBody, /const whatsAppUrls = useSmartWhatsAppUrls\(contactable\);/);
  assert.match(
    centerBody,
    /\{hasContactablePhone\(item\.phone\) \? \(\s*<button\s+type="button"\s+onClick=\{\(\) => \{\s*void buildSmartReminderUrl\(item\)\.then\(\(url\) => \{\s*if \(url\) openWhatsAppLink\(url\);\s*\}\);\s*\}\}/,
  );
});

test('windows each priority section in batches of 25 and disables bulk prefetch on queue links', () => {
  assert.match(source, /const SECTION_BATCH = 25;/);

  const centerBody = source.slice(source.indexOf('export function CobranzaCenter('));
  assert.match(
    centerBody,
    /const \[visibleBySection, setVisibleBySection\] = useState<Record<string, number>>\(\{\}\);/,
  );
  assert.match(
    centerBody,
    /const visibleCount = visibleBySection\[section\.key\] \?\? SECTION_BATCH;\s*const visibleItems = section\.items\.slice\(0, visibleCount\);\s*const remaining = section\.items\.length - visibleItems\.length;/,
  );
  assert.match(centerBody, /\{visibleItems\.map\(\(item\) => \{/);
  assert.match(
    centerBody,
    /Mostrar \$\{Math\.min\(SECTION_BATCH, remaining\)\} más \(quedan \$\{remaining\}\)/,
  );
  assert.match(centerBody, /Mostrar todos \(\$\{section\.items\.length\}\)/);

  assert.match(
    centerBody,
    /<Link\s+href=\{`\/clientes\/\$\{item\.clientId\}`\}\s+prefetch=\{false\}/,
  );
  assert.match(
    centerBody,
    /<Link\s+href=\{`\/prestamos\/cobrar\?loanId=\$\{item\.loanId\}`\}\s+prefetch=\{false\}/,
  );
});

test('adds a Polymet search bar that filters the queue, clears search and shows empty-search feedback', () => {
  const centerBody = source.slice(source.indexOf('export function CobranzaCenter('));

  assert.match(source, /import \{ ShortcutBadge \} from '@\/components\/ui\/shortcut-badge';/);
  assert.match(
    source,
    /function normalizeSearchText\(value: string\) \{\s*return value\s*\.normalize\('NFD'\)\s*\.replace\(\/\[\\u0300-\\u036f\]\/g, ''\)\s*\.toLowerCase\(\)\s*\.trim\(\);\s*\}/,
  );
  assert.match(centerBody, /const \[searchQuery, setSearchQuery\] = useState\(''\);/);
  assert.match(centerBody, /aria-label="Buscar en cobranza"/);
  assert.match(centerBody, /data-shortcut-search="true"/);
  assert.match(centerBody, /data-shortcut-search="true"[\s\S]*?value=\{searchQuery\}[\s\S]*?onChange=\{\(event\) => handleSearchChange\(event\.target\.value\)\}/);
  assert.match(centerBody, /aria-label="Limpiar búsqueda"[\s\S]*?onClick=\{\(\) => handleSearchChange\(''\)\}/);
  assert.match(centerBody, /Sin coincidencias para esta búsqueda/);
  assert.match(centerBody, /Limpiar búsqueda/);
  assert.match(centerBody, /\{searchQuery\.trim\(\) \? \([\s\S]*?\{filteredQueue\.length\} de \{allQueue\.length\} en cola/);
  assert.match(centerBody, /<ShortcutBadge keys=\{\['\/'\]\} tone="input"/);
  assert.match(centerBody, /<BulkReminderModal items=\{filteredQueue\}/);
});

test('wires real undo via unmarkLoanManagedToday when unchecking a managed item', () => {
  const centerBody = source.slice(source.indexOf('export function CobranzaCenter('));

  assert.match(
    source,
    /import \{\s*createCollectionInteraction,\s*unmarkLoanManagedToday,\s*\} from '@\/lib\/api\/collection-interactions';/,
  );
  assert.match(source, /import \{ toast \} from '@\/lib\/toast';/);
  assert.match(centerBody, /await unmarkLoanManagedToday\(item\.loanId\);/);
  assert.match(centerBody, /toast\.success\('Marcado como pendiente\.'\);/);
  assert.match(centerBody, /toast\.error\('No se pudo desmarcar la gestión\.'\);/);
  assert.match(centerBody, /setManagedOverrides\(\(prev\) => \(\{ \.\.\.prev, \[item\.loanId\]: false \}\)\);/);
});

test('adds a quick result picker with fast actions and auto-marks WhatsApp as sent', () => {
  const centerBody = source.slice(source.indexOf('export function CobranzaCenter('));

  assert.match(centerBody, /const \[quickResultLoanId, setQuickResultLoanId\] = useState<string \| null>\(null\);/);
  assert.match(source, /label: 'Contactado'/);
  assert.match(source, /label: 'No contestó'/);
  assert.match(source, /label: 'WhatsApp enviado'/);
  assert.match(centerBody, /Promesa de pago/);
  assert.match(centerBody, /markWhatsAppSent\(item\)/);
  assert.match(centerBody, /channel: 'WHATSAPP'/);
  assert.match(centerBody, /notes: 'Recordatorio enviado por WhatsApp'/);
  assert.match(centerBody, /rounded-2xl border border-border-soft bg-card p-1\.5 shadow-modal/);
  assert.match(centerBody, /overflow-visible rounded-2xl bg-card/);
  assert.doesNotMatch(centerBody, /overflow-hidden rounded-2xl bg-card py-3\.5/);
  assert.match(centerBody, /useEscapeKey\(\(\) => setQuickResultLoanId\(null\)/);
  assert.match(centerBody, /if \(!quickResultRef\.current\?\.contains\(event\.target as Node\)\)/);
});

test('adds smart quick filters for portfolio, card and quick toggles', () => {
  const centerBody = source.slice(source.indexOf('export function CobranzaCenter('));

  assert.match(centerBody, /aria-label="Filtrar por cartera"/);
  assert.match(centerBody, /Todas las carteras/);
  assert.match(centerBody, /aria-label="Filtrar por tarjeta"/);
  assert.match(centerBody, /Sin tarjeta/);
  assert.match(centerBody, /Con tarjeta/);
  assert.match(centerBody, /aria-pressed=\{onlyUnmanaged\}/);
  assert.match(centerBody, /Sin gestionar/);
  assert.match(centerBody, /aria-pressed=\{onlyPromises\}/);
  assert.match(centerBody, /Promesas hoy/);
  assert.match(centerBody, /Limpiar filtros/);
  assert.match(centerBody, /const \[portfolioFilter, setPortfolioFilter\] = useState\('ALL'\);/);
  assert.match(centerBody, /const \[cardFilter, setCardFilter\] = useState<'ALL' \| 'NO_CARD' \| 'WITH_CARD'>\('ALL'\);/);
  assert.match(centerBody, /const \[onlyUnmanaged, setOnlyUnmanaged\] = useState\(false\);/);
  assert.match(centerBody, /const \[onlyPromises, setOnlyPromises\] = useState\(false\);/);
});

test('links P-code to loan detail, shows card badge and renders last contact context', () => {
  const centerBody = source.slice(source.indexOf('export function CobranzaCenter('));

  assert.match(
    centerBody,
    /<Link\s+href=\{`\/prestamos\/\$\{item\.loanId\}`\}\s+prefetch=\{false\}\s+title="Ver detalle del préstamo"/,
  );
  assert.match(centerBody, /<CreditCard aria-hidden="true" className="size-3 shrink-0" \/>/);
  assert.match(centerBody, /Tarjeta/);
  assert.match(source, /Último contacto:/);
  assert.match(source, /CONTACTED: 'Contactado'/);
  assert.match(source, /NO_ANSWER: 'No contestó'/);
  assert.match(source, /PAYMENT_PROMISE: 'Promesa'/);
  assert.match(source, /EXTENSION_REQUEST: 'Pidió prórroga'/);
  assert.match(source, /WRONG_NUMBER: 'Número incorrecto'/);
  assert.match(source, /DISPUTE: 'En desacuerdo'/);
  assert.match(centerBody, /const \[localLastContactOverrides, setLocalLastContactOverrides\]/);
});

test('adds automation filters, escalation badges and guarantor actions', () => {
  const centerBody = source.slice(source.indexOf('export function CobranzaCenter('));

  assert.match(centerBody, /const \[hideFuturePromises, setHideFuturePromises\] = useState\(false\);/);
  assert.match(centerBody, /const \[onlyEscalation, setOnlyEscalation\] = useState\(false\);/);
  assert.match(centerBody, /aria-pressed=\{hideFuturePromises\}/);
  assert.match(centerBody, /Ocultar promesas futuras/);
  assert.match(centerBody, /item\.hasFuturePromise !== true/);
  assert.match(centerBody, /aria-pressed=\{onlyEscalation\}/);
  assert.match(centerBody, /Escalamiento/);
  assert.match(centerBody, /item\.escalationLevel === 'CRITICAL'/);
  assert.match(centerBody, /item\.escalationLevel === 'GUARANTOR'/);
  assert.match(centerBody, /ShieldAlert/);
  assert.match(centerBody, /Escalamiento crítico/);
  assert.match(centerBody, /Avisar garante/);
  assert.match(source, /import \{ todayInOffice \} from '@\/components\/cash\/cash-utils';/);
  assert.match(centerBody, /title="Crear tarea de escalamiento"/);
  assert.match(centerBody, /nextFollowUpDate: todayInOffice\(\)/);
  assert.match(centerBody, /toast\.success\('Tarea de escalamiento creada\.'\);/);
  assert.match(centerBody, /href=\{`tel:\$\{item\.guarantorPhone\}`\}/);
  assert.match(centerBody, /item\.guarantorName \?\? item\.guarantorPhone/);
  assert.match(centerBody, /Garante/);
});

test('uses Polymet semantic tokens, clean Spanish UTF-8, no hardcoded hex and no alert()', () => {
  assert.doesNotMatch(source, /#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b/i);
  assert.doesNotMatch(source, /\balert\s*\(/);
  assert.doesNotMatch(source, /\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2\u20AC/);
  assert.match(source, /Centro de cobranza/);
  assert.match(source, /Cola de cobranza/);
  assert.match(source, /Agenda y tareas/);
  assert.match(source, /bg-page/);
  assert.match(source, /bg-card/);
  assert.match(source, /rounded-panel/);
});
