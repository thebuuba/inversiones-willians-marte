import type { LoanRequestItem } from '@inversiones/shared';
import { requestAmount, requestName } from '@/lib/request-display';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function buildRequestPrintDocument(data: LoanRequestItem): string {
  const name = escapeHtml(requestName(data));
  const amount = escapeHtml(requestAmount(data));
  const createdAt = new Date(data.createdAt);
  const receivedDate = escapeHtml(
    createdAt.toLocaleDateString('es-DO', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
  );
  const shortDate = escapeHtml(createdAt.toLocaleDateString('es-DO'));
  const generatedAt = escapeHtml(
    new Date().toLocaleString('es-DO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
  );
  const description = escapeHtml(data.description?.trim() || 'Sin descripción registrada.');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Solicitud de préstamo · ${name}</title>
  <style>
    @page { size: letter portrait; margin: 16mm 18mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #ffffff;
      color: #000000;
      font-family: 'Segoe UI', Arial, Helvetica, sans-serif;
      font-size: 13.5px;
      font-weight: 600;
      line-height: 1.45;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
      text-rendering: geometricPrecision;
      font-variant-numeric: tabular-nums;
    }
    h1, h2, p, dl, dd { margin: 0; }
    .sheet {
      display: flex;
      flex-direction: column;
      min-height: 247mm;
      background: #ffffff;
      overflow-wrap: anywhere;
    }
    .accent-bar { height: 4px; background: #0D9488; margin-bottom: 18px; flex-shrink: 0; }
    .header-band {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: start;
      gap: 20px;
      break-inside: avoid;
    }
    .brand-name { color: #000000; font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
    .document-title { margin-top: 4px; color: #0D9488; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.12em; }
    .document-meta { text-align: right; }
    .date-label { color: #475569; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; }
    .received { margin-top: 4px; color: #000000; font-size: 13.5px; font-weight: 700; }
    .executive-summary {
      display: grid;
      grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
      gap: 20px;
      margin-top: 18px;
      padding: 22px 0;
      border-top: 2px solid #000000;
      border-bottom: 1px solid #CBD5E1;
      break-inside: avoid;
    }
    .eyebrow { color: #0D9488; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.1em; }
    .applicant-name { margin-top: 8px; color: #000000; font-size: 26px; font-weight: 800; line-height: 1.15; }
    .amount-summary { text-align: right; }
    .amount-summary .eyebrow { color: #475569; }
    .amount { margin-top: 8px; color: #000000; font-size: 30px; font-weight: 800; line-height: 1.1; }
    .section { margin-top: 22px; }
    .section-title { margin-bottom: 10px; color: #0D9488; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.1em; break-after: avoid; }
    .data-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 28px; border-top: 1.5px solid #0F172A; }
    .data-cell {
      padding: 13px 0;
      border-bottom: 1px solid #CBD5E1;
      break-inside: avoid;
    }
    .data-cell dt { color: #475569; font-size: 10.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; }
    .data-cell dd { margin-top: 5px; color: #000000; font-size: 14px; font-weight: 700; }
    .description {
      border-left: 3px solid #0D9488;
      padding: 4px 0 4px 16px;
      color: #000000;
      font-size: 14px;
      font-weight: 600;
      line-height: 1.65;
      white-space: pre-wrap;
      orphans: 3;
      widows: 3;
    }
    .footer {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
      margin-top: auto;
      padding-top: 12px;
      border-top: 1px solid #CBD5E1;
      color: #475569;
      font-size: 11px;
      font-weight: 600;
      break-inside: avoid;
    }
    .footer-meta { text-align: right; }
  </style>
</head>
<body>
  <main class="sheet">
    <div class="accent-bar" aria-hidden="true"></div>
    <header class="header-band">
      <div>
        <h1 class="brand-name">Inversiones Willians Marte</h1>
        <p class="document-title">Solicitud de préstamo</p>
      </div>
      <div class="document-meta">
        <p class="date-label">Fecha de emisión</p>
        <p class="received">${receivedDate}</p>
      </div>
    </header>
    <section class="executive-summary" aria-label="Resumen de la solicitud">
      <div>
        <p class="eyebrow">Solicitante</p>
        <h2 class="applicant-name">${name}</h2>
      </div>
      <div class="amount-summary">
        <p class="eyebrow">Monto solicitado</p>
        <p class="amount">${amount}</p>
      </div>
    </section>
    <section class="section">
      <h2 class="section-title">Datos del solicitante</h2>
      <dl class="data-grid">
        <div class="data-cell"><dt>Cédula</dt><dd>${escapeHtml(data.identification || '—')}</dd></div>
        <div class="data-cell"><dt>Teléfono</dt><dd>${escapeHtml(data.phone || '—')}</dd></div>
        <div class="data-cell"><dt>Referente</dt><dd>${escapeHtml(data.reference || '—')}</dd></div>
        <div class="data-cell"><dt>Fecha de solicitud</dt><dd>${shortDate}</dd></div>
      </dl>
    </section>
    <section class="section">
      <h2 class="section-title">Propósito / Descripción</h2>
      <div class="description">${description}</div>
    </section>
    <footer class="footer">
      <span>Inversiones Willians Marte</span>
      <span class="footer-meta">Impreso el ${generatedAt}</span>
    </footer>
  </main>
</body>
</html>`;
}
