import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const cardSource = readFileSync(
  new URL('./client-credit-intelligence-card.tsx', import.meta.url),
  'utf8',
);
const clientsApiSource = readFileSync(
  new URL('../../lib/api/clients.ts', import.meta.url),
  'utf8',
);
const newLoanSource = readFileSync(
  new URL('../loans/new-loan-page.tsx', import.meta.url),
  'utf8',
);
const clientDetailSource = readFileSync(
  new URL('../clients/client-detail-page.tsx', import.meta.url),
  'utf8',
);

test('uses the intelligence endpoint through the one-minute client cache', () => {
  assert.match(
    clientsApiSource,
    /api\.get<ApiResponse<ClientIntelligenceReport>>\(\s*`\/clients\/\$\{id\}\/intelligence`,\s*\)/,
  );
  assert.match(
    cardSource,
    /useClientCache\(\s*`client-intelligence:\$\{clientId\}`,\s*\(\) => getClientIntelligence\(clientId\),\s*60_000,\s*'No se pudo evaluar el perfil crediticio\.',\s*\)/,
  );
});

test('follows Polymet surfaces, radii, numeric typography and async states', () => {
  assert.match(cardSource, /variant === 'full' \? 'rounded-panel' : 'rounded-2xl'/);
  assert.match(cardSource, /bg-card/);
  assert.match(cardSource, /shadow-card/);
  assert.match(cardSource, /tabular-nums/);
  assert.match(cardSource, /<SkeletonBone/);
  assert.match(cardSource, /role="alert"/);
  assert.match(cardSource, />\s*Reintentar\s*</);
  assert.doesNotMatch(cardSource, /#[\da-f]{3,8}\b/i);
  assert.doesNotMatch(cardSource, /\balert\s*\(/);
  assert.doesNotMatch(cardSource, /bg-black|bg-text-primary/);
});

test('maps every traffic light to visible text and semantic state tokens', () => {
  assert.match(
    cardSource,
    /GREEN:\s*\{[\s\S]*?label: 'Aprobable'[\s\S]*?bg-state-success-bg text-state-success/,
  );
  assert.match(
    cardSource,
    /YELLOW:\s*\{[\s\S]*?label: 'Revisar'[\s\S]*?bg-state-warning-bg text-state-warning/,
  );
  assert.match(
    cardSource,
    /RED:\s*\{[\s\S]*?label: 'Alto riesgo'[\s\S]*?bg-state-danger-bg text-state-danger/,
  );
  assert.match(cardSource, /Grado \{data\.grade\} · \{data\.score\}\/100/);
});

test('renders credit metrics, payment behavior and the optional suggested amount action', () => {
  for (const label of [
    'Exposición actual',
    'Puntualidad',
    'Monto máx. sugerido',
    'Hábito real de pago',
  ]) {
    assert.ok(cardSource.includes(label), `missing metric label: ${label}`);
  }
  assert.match(cardSource, /data\.paymentBehavior\.summary/);
  assert.match(cardSource, /Día habitual: \{data\.paymentBehavior\.typicalPayDay\}/);
  assert.match(cardSource, /suggestedAmount !== null && suggestedAmount > 0/);
  assert.match(cardSource, /onClick=\{\(\) => onApplySuggestedAmount\(suggestedAmount\)\}/);
  assert.match(cardSource, />\s*Usar monto\s*</);
});

test('shows risk and fraud alerts only when present with severity-specific icons and tokens', () => {
  assert.match(cardSource, /data\.riskAlerts\.length > 0/);
  assert.match(cardSource, /Alertas de riesgo \/ fraude/);
  assert.match(cardSource, /const RiskIcon = highSeverity \? ShieldAlert : AlertTriangle/);
  assert.match(
    cardSource,
    /highSeverity[\s\S]*?border-state-danger\/25 bg-state-danger-bg text-state-danger[\s\S]*?border-state-warning\/25 bg-state-warning-bg text-state-warning/,
  );
});

test('collapses the full variant into a single-row summary bar with an accessible toggle', () => {
  assert.match(cardSource, /defaultExpanded\?: boolean/);
  assert.match(cardSource, /ChevronDown/);
  assert.match(cardSource, /aria-expanded=\{isExpanded\}/);
  assert.match(cardSource, /Ver detalle/);
  assert.match(cardSource, /Ocultar/);
  assert.match(cardSource, /rotate-180/);
  assert.match(cardSource, /variant === 'compact' \|\| defaultExpanded/);
  assert.match(cardSource, /expandedOverrides\[clientId\]/);
  assert.match(
    cardSource,
    /rounded-panel bg-card px-5 py-3\.5 shadow-card dark:ring-1 dark:ring-white\/5/,
  );
  assert.match(cardSource, /Máx\. sugerido/);
  assert.match(cardSource, /alertCount === 1 \? 'alerta' : 'alertas'/);
  assert.doesNotMatch(cardSource, /useEffect/);
});

test('integrates the compact card beside the selected-client loan flow', () => {
  assert.match(
    newLoanSource,
    /selectedClient \? \(\s*<ClientCreditIntelligenceCard\s*clientId=\{selectedClient\.id\}\s*variant="compact"/,
  );
  assert.match(
    newLoanSource,
    /onApplySuggestedAmount=\{\(suggestedAmount\) =>\s*onAmountChange\(formatNumberInput\(String\(suggestedAmount\)\)\)\s*\}/,
  );
});

test('integrates the full card into the client detail Acciones modal', () => {
  assert.match(
    clientDetailSource,
    /<ClientCreditIntelligenceCard\s+clientId=\{activeClient\.id\}\s+variant="full"\s+defaultExpanded\s*\/>/,
  );
  assert.match(clientDetailSource, /Perfil crediticio/);
});
