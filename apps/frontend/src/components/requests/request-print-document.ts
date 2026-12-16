import type { LoanRequestItem } from '@inversiones/shared';
import { requestAmount, requestName } from '@/lib/request-display';

const statusLabels = new Map<string, string>([
  ['PENDING', 'Pendiente'],
  ['UNDER_REVIEW', 'En revisión'],
  ['APPROVED', 'Aprobada'],
  ['REJECTED', 'Rechazada'],
]);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function buildRequestPrintDocument(data: LoanRequestItem): string {
  const code = escapeHtml(data.code);
  const name = escapeHtml(requestName(data));
  const amount = escapeHtml(requestAmount(data));
  const status = escapeHtml(statusLabels.get(data.status) ?? data.status);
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
  <title>Solicitud ${code}</title>
  <style>
    @page { size: letter portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #ffffff;
      color: #0F172A;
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
      min-height: 250mm;
      background: #ffffff;
      overflow-wrap: anywhere;
    }
    .header-band {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
      padding-bottom: 18px;
      border-bottom: 3px solid #0D9488;
      break-inside: avoid;
    }
    .brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .brand-emblem {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 46px;
      height: 46px;
      border: 2px solid #0D9488;
      border-radius: 50%;
      color: #ffffff;
      background: #0D9488;
      font-size: 19px;
      font-weight: 800;
    }
    .brand-name { color: #000000; font-size: 18px; font-weight: 800; }
    .document-title { margin-top: 3px; color: #0F172A; font-size: 14px; font-weight: 700; }
    .document-meta { display: grid; justify-items: end; gap: 8px; min-width: 110px; }
    .code-pill, .status-badge {
      border: 1.5px solid #0F172A;
      border-radius: 999px;
      padding: 5px 12px;
      background: #ffffff;
      color: #000000;
      font-size: 12px;
      font-weight: 800;
      text-align: center;
    }
    .executive-summary {
      display: grid;
      grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
      gap: 20px;
      margin-top: 22px;
      padding: 20px;
      border: 1.5px solid #0F172A;
      border-left: 5px solid #0D9488;
      border-radius: 10px;
      background: #ffffff;
      break-inside: avoid;
    }
    .eyebrow { color: #334155; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; }
    .applicant-name { margin-top: 8px; color: #000000; font-size: 22px; font-weight: 800; line-height: 1.2; }
    .received { margin-top: 10px; color: #334155; font-size: 12px; }
    .amount-summary { text-align: right; }
    .amount { margin-top: 8px; color: #000000; font-size: 28px; font-weight: 800; line-height: 1.2; }
    .section { margin-top: 22px; }
    .section-title { margin-bottom: 10px; color: #0F172A; font-size: 13px; font-weight: 800; break-after: avoid; }
    .data-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .data-cell {
      padding: 12px 14px;
      border: 1.5px solid #CBD5E1;
      border-radius: 10px;
      background: #ffffff;
      break-inside: avoid;
    }
    .data-cell dt { color: #334155; font-size: 10.5px; font-weight: 800; text-transform: uppercase; letter-spacing: .05em; }
    .data-cell dd { margin-top: 5px; color: #000000; font-size: 14px; font-weight: 700; }
    .description {
      min-height: 94px;
      padding: 14px;
      border: 1.5px solid #CBD5E1;
      border-radius: 10px;
      background: #ffffff;
      color: #000000;
      font-size: 13.5px;
      line-height: 1.55;
      white-space: pre-wrap;
      orphans: 3;
      widows: 3;
    }
    .signatures { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 32px; margin: 46px 0 28px; break-inside: avoid; }
    .signature { padding-top: 10px; border-top: 1.5px solid #000000; color: #000000; font-size: 12px; font-weight: 700; }
    .footer {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
      margin-top: auto;
      padding-top: 12px;
      border-top: 1.5px solid #CBD5E1;
      color: #334155;
      font-size: 11px;
      font-weight: 600;
      break-inside: avoid;
    }
    .footer-meta { text-align: right; }
  </style>
</head>
<body>
  <main class="sheet">
    <header class="header-band">
      <div class="brand">
        <div class="brand-emblem">IW</div>
        <div>
          <h1 class="brand-name">Inversiones Willians Marte</h1>
          <p class="document-title">Solicitud de préstamo</p>
        </div>
      </div>
      <div class="document-meta">
        <div class="code-pill">${code}</div>
        <div class="status-badge">${status}</div>
      </div>
    </header>
    <section class="executive-summary" aria-label="Resumen de la solicitud">
      <div>
        <p class="eyebrow">Solicitante</p>
        <h2 class="applicant-name">${name}</h2>
        <p class="received">Recibido el ${receivedDate}</p>
      </div>
      <div class="amount-summary">
        <p class="eyebrow">Monto solicitado</p>
        <p class="amount">${amount}</p>
      </div>
    </section>
    <section class="section">
      <h2 class="section-title">Datos del solicitante y registro</h2>
      <dl class="data-grid">
        <div class="data-cell"><dt>Cédula</dt><dd>${escapeHtml(data.identification || '—')}</dd></div>
        <div class="data-cell"><dt>Teléfono</dt><dd>${escapeHtml(data.phone || '—')}</dd></div>
        <div class="data-cell"><dt>Referente</dt><dd>${escapeHtml(data.reference || '—')}</dd></div>
        <div class="data-cell"><dt>Código</dt><dd>${code}</dd></div>
        <div class="data-cell"><dt>Fecha de solicitud</dt><dd>${shortDate}</dd></div>
        <div class="data-cell"><dt>Estado actual</dt><dd>${status}</dd></div>
      </dl>
    </section>
    <section class="section">
      <h2 class="section-title">Propósito / Descripción</h2>
      <div class="description">${description}</div>
    </section>
    <section class="signatures" aria-label="Evaluación y firmas">
      <p class="signature">Firma del solicitante</p>
      <p class="signature">Evaluación y aprobación · IWM</p>
    </section>
    <footer class="footer">
      <span>Inversiones Willians Marte · Documento oficial de solicitud</span>
      <span class="footer-meta">${code} · Generado el ${generatedAt}</span>
    </footer>
  </main>
</body>
</html>`;
}
