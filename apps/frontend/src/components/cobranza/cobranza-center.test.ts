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
