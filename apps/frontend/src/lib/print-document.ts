import {
  emitPrintToast,
  getDesktopPrinterConfig,
  hasTauriPrinterBridge,
  openDesktopCashDrawer,
  printSilentDesktop,
} from './desktop-printer';
import { isMacPlatform } from './keyboard-shortcuts';
import { enqueueRemotePrintJob, type PrintJobKind } from './print-jobs-api';

export interface PrintableDocumentParts {
  title: string | null;
  styles: string;
  bodyHtml: string;
  bodyStyle: string;
}

export interface ScopedPrintCss {
  pageRules: string;
  scopedRules: string;
}

export interface PaperSpec {
  kind: 'receipt' | 'document';
  widthMm: number;
  heightMm: number | null;
  orientation: 'portrait' | 'landscape';
}

export interface PrintDocumentOptions {
  title?: string;
  forceDialog?: boolean;
}

export const PRINT_ROOT_ID = 'iwm-print-root';
export const PRINT_STYLE_ID = 'iwm-print-style';
export const PRINTING_CLASS = 'iwm-printing';
const SILENT_RENDER_ROOT_ID = 'iwm-silent-render-root';
const SILENT_RENDER_STYLE_ID = 'iwm-silent-render-style';
const FALLBACK_CLEANUP_MS = 60_000;
const LETTER_WIDTH_MM = 215.9;
const LETTER_HEIGHT_MM = 279.4;

let activeCleanup: (() => void) | null = null;

function decodeBasicEntities(value: string): string {
  return value
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/gi, '&');
}

function stripScriptTags(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/?>/gi, '');
}

/**
 * Extracts title, stylesheet text, body markup, and body inline style from a full HTML document
 * (or fragment). Uses DOMParser in browsers/WebViews with a regex fallback for non-DOM runtimes.
 */
export function extractPrintableParts(html: string): PrintableDocumentParts {
  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    doc.querySelectorAll('script').forEach((script) => script.remove());
    const styles = Array.from(doc.querySelectorAll('style'))
      .map((style) => style.textContent ?? '')
      .join('\n');
    const title = doc.title?.trim() || null;
    const bodyStyle = doc.body?.getAttribute('style')?.trim() || '';
    const bodyHtml = doc.body ? doc.body.innerHTML : stripScriptTags(html);
    return { title, styles, bodyHtml, bodyStyle };
  }

  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i);
  const title = titleMatch ? decodeBasicEntities(titleMatch[1]).trim() || null : null;

  const styleChunks: string[] = [];
  for (const match of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)) {
    if (match[1]) styleChunks.push(match[1]);
  }
  const styles = styleChunks.join('\n');

  const bodyMatch = html.match(/<body\b([^>]*)>([\s\S]*?)<\/body\s*>/i);
  let bodyStyle = '';
  let rawBody = html;
  if (bodyMatch) {
    const bodyAttrs = bodyMatch[1] ?? '';
    const styleAttrMatch =
      bodyAttrs.match(/\bstyle\s*=\s*"([^"]*)"/i) ??
      bodyAttrs.match(/\bstyle\s*=\s*'([^']*)'/i);
    bodyStyle = styleAttrMatch ? decodeBasicEntities(styleAttrMatch[1]).trim() : '';
    rawBody = bodyMatch[2] ?? '';
  }

  const bodyHtml = stripScriptTags(
    rawBody
      .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '')
      .replace(/<title\b[^>]*>[\s\S]*?<\/title\s*>/gi, ''),
  );

  return { title, styles, bodyHtml, bodyStyle };
}

function stripCssComments(css: string): string {
  let result = '';
  let i = 0;
  let quote: string | null = null;

  while (i < css.length) {
    const ch = css[i];
    const next = css[i + 1];

    if (quote) {
      result += ch;
      if (ch === '\\' && i + 1 < css.length) {
        result += next;
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      result += ch;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '*') {
      const end = css.indexOf('*/', i + 2);
      if (end === -1) break;
      result += ' ';
      i = end + 2;
      continue;
    }

    result += ch;
    i += 1;
  }

  return result;
}

function splitSelectors(selectorList: string): string[] {
  const parts: string[] = [];
  let current = '';
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote: string | null = null;

  for (let i = 0; i < selectorList.length; i += 1) {
    const ch = selectorList[i];
    if (quote) {
      current += ch;
      if (ch === '\\' && i + 1 < selectorList.length) {
        current += selectorList[i + 1];
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '(') parenDepth += 1;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === '[') bracketDepth += 1;
    else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === ',' && parenDepth === 0 && bracketDepth === 0) {
      const trimmed = current.trim();
      if (trimmed) parts.push(trimmed);
      current = '';
      continue;
    }
    current += ch;
  }

  const trimmed = current.trim();
  if (trimmed) parts.push(trimmed);
  return parts;
}

function scopeSingleSelector(rawSelector: string, rootSelector: string): string {
  const selector = rawSelector.trim();
  if (!selector) return '';
  if (selector === '*') return `${rootSelector}, ${rootSelector} *`;

  if (
    selector === rootSelector ||
    selector.startsWith(`${rootSelector} `) ||
    selector.startsWith(`${rootSelector}>`) ||
    selector.startsWith(`${rootSelector}+`) ||
    selector.startsWith(`${rootSelector}~`) ||
    selector.startsWith(`${rootSelector}.`) ||
    selector.startsWith(`${rootSelector}#`) ||
    selector.startsWith(`${rootSelector}:`) ||
    selector.startsWith(`${rootSelector}[`)
  ) {
    return selector;
  }

  const docRootMatch = selector.match(/^(?:html\s+body|html|body|:root)(?=$|[\s>+~.:[#])/i);
  if (docRootMatch) {
    const remainder = selector.slice(docRootMatch[0].length);
    return remainder ? `${rootSelector}${remainder}` : rootSelector;
  }

  return `${rootSelector} ${selector}`;
}

function scopeSelectorList(selectorList: string, rootSelector: string): string {
  const seen = new Set<string>();
  const scoped: string[] = [];

  for (const raw of splitSelectors(selectorList)) {
    const next = scopeSingleSelector(raw, rootSelector);
    if (!next || seen.has(next)) continue;
    seen.add(next);
    scoped.push(next);
  }

  return scoped.join(', ');
}

interface CssBlock {
  prelude: string;
  body: string;
}

function parseCssBlocks(css: string): CssBlock[] {
  const blocks: CssBlock[] = [];
  let i = 0;
  let preludeStart = 0;
  let quote: string | null = null;

  while (i < css.length) {
    const ch = css[i];
    if (quote) {
      if (ch === '\\' && i + 1 < css.length) {
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      i += 1;
      continue;
    }
    if (ch === ';') {
      // Skip top-level statement at-rules such as @charset / @import without braces.
      preludeStart = i + 1;
      i += 1;
      continue;
    }
    if (ch === '{') {
      const prelude = css.slice(preludeStart, i).trim();
      let depth = 1;
      const bodyStart = i + 1;
      i += 1;
      let innerQuote: string | null = null;

      while (i < css.length && depth > 0) {
        const innerCh = css[i];
        if (innerQuote) {
          if (innerCh === '\\' && i + 1 < css.length) {
            i += 2;
            continue;
          }
          if (innerCh === innerQuote) innerQuote = null;
          i += 1;
          continue;
        }
        if (innerCh === '"' || innerCh === "'") {
          innerQuote = innerCh;
          i += 1;
          continue;
        }
        if (innerCh === '{') depth += 1;
        else if (innerCh === '}') depth -= 1;
        i += 1;
      }

      const bodyEnd = depth === 0 ? i - 1 : css.length;
      const body = css.slice(bodyStart, bodyEnd).trim();
      if (prelude) {
        blocks.push({ prelude, body });
      }
      preludeStart = i;
      continue;
    }
    i += 1;
  }

  return blocks;
}

/**
 * Separates @page rules from document CSS and prefixes all normal selectors with `rootSelector`
 * without relying on CSS @scope (compatible with macOS 11+ WKWebView and Windows WebView2).
 */
export function scopePrintCss(css: string, rootSelector = `#${PRINT_ROOT_ID}`): ScopedPrintCss {
  const cleaned = stripCssComments(css);
  const pageChunks: string[] = [];
  const scopedChunks: string[] = [];

  for (const block of parseCssBlocks(cleaned)) {
    const prelude = block.prelude;
    const lower = prelude.toLowerCase();

    if (lower.startsWith('@page')) {
      pageChunks.push(`${prelude} { ${block.body} }`);
      continue;
    }

    if (/^@media\s+print$/i.test(prelude)) {
      const inner = scopePrintCss(block.body, rootSelector);
      if (inner.pageRules) pageChunks.push(inner.pageRules);
      if (inner.scopedRules) scopedChunks.push(inner.scopedRules);
      continue;
    }

    if (/^@(?:media|supports|layer|container)\b/i.test(prelude)) {
      const inner = scopePrintCss(block.body, rootSelector);
      if (inner.pageRules) pageChunks.push(inner.pageRules);
      if (inner.scopedRules) scopedChunks.push(`${prelude} { ${inner.scopedRules} }`);
      continue;
    }

    if (/^@(?:keyframes|-webkit-keyframes|font-face|property|counter-style)\b/i.test(prelude)) {
      scopedChunks.push(`${prelude} { ${block.body} }`);
      continue;
    }

    if (prelude.startsWith('@')) {
      scopedChunks.push(`${prelude} { ${block.body} }`);
      continue;
    }

    const scopedSelector = scopeSelectorList(prelude, rootSelector);
    if (scopedSelector) {
      scopedChunks.push(`${scopedSelector} { ${block.body} }`);
    }
  }

  return {
    pageRules: pageChunks.join('\n'),
    scopedRules: scopedChunks.join('\n'),
  };
}

/**
 * Detects whether a standalone printable HTML document targets a thermal receipt roll
 * or a Letter-sized page, along with its dimensions and orientation.
 */
export function extractPaperSpec(html: string): PaperSpec {
  const parts = extractPrintableParts(html);
  const cleanedCss = stripCssComments(parts.styles);

  for (const block of parseCssBlocks(cleanedCss)) {
    if (!block.prelude.toLowerCase().startsWith('@page')) continue;
    const sizeMatch = block.body.match(/\bsize\s*:\s*([^;!}]+)/i);
    if (!sizeMatch) continue;
    const value = sizeMatch[1].trim().toLowerCase().replace(/\s+/g, ' ');

    if (/\bletter\b/.test(value)) {
      if (/\blandscape\b/.test(value)) {
        return {
          kind: 'document',
          widthMm: LETTER_HEIGHT_MM,
          heightMm: LETTER_WIDTH_MM,
          orientation: 'landscape',
        };
      }
      return {
        kind: 'document',
        widthMm: LETTER_WIDTH_MM,
        heightMm: LETTER_HEIGHT_MM,
        orientation: 'portrait',
      };
    }

    const mmMatch = value.match(/(\d+(?:\.\d+)?)mm\b/);
    if (mmMatch) {
      const widthMm = Number.parseFloat(mmMatch[1]);
      if (Number.isFinite(widthMm) && widthMm > 0 && widthMm <= 110) {
        return {
          kind: 'receipt',
          widthMm,
          heightMm: null,
          orientation: 'portrait',
        };
      }
    }
  }

  if (/\.receipt\b|width\s*:\s*300px/i.test(html)) {
    return {
      kind: 'receipt',
      widthMm: 80,
      heightMm: null,
      orientation: 'portrait',
    };
  }

  return {
    kind: 'document',
    widthMm: LETTER_WIDTH_MM,
    heightMm: LETTER_HEIGHT_MM,
    orientation: 'portrait',
  };
}

function stripDataUriBase64Prefix(dataUri: string): string {
  return dataUri.replace(/^data:[^;]+(?:;[^,]+)*;base64,/i, '').trim();
}

function waitForAnimationFrame(): Promise<void> {
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    return new Promise((resolve) => {
      window.requestAnimationFrame(() => resolve());
    });
  }
  return new Promise((resolve) => {
    setTimeout(resolve, 16);
  });
}

function resolvePaperSpecForKind(html: string, kind?: PrintJobKind): PaperSpec {
  const extracted = extractPaperSpec(html);
  if (kind === 'RECEIPT_THERMAL' && extracted.kind !== 'receipt') {
    return {
      kind: 'receipt',
      widthMm: 76,
      heightMm: null,
      orientation: 'portrait',
    };
  }
  if (kind === 'DOCUMENT_LETTER' && extracted.kind !== 'document') {
    return {
      kind: 'document',
      widthMm: LETTER_WIDTH_MM,
      heightMm: LETTER_HEIGHT_MM,
      orientation: 'portrait',
    };
  }
  return extracted;
}

async function renderHtmlToSilentPayload(
  spec: PaperSpec,
  parts: PrintableDocumentParts,
): Promise<{ format: 'pdf' | 'png'; dataBase64: string; paperHeightMm: number }> {
  const format: 'pdf' | 'png' = isMacPlatform() ? 'pdf' : 'png';
  let styleEl: HTMLStyleElement | null = null;
  let rootEl: HTMLDivElement | null = null;

  try {
    document.getElementById(SILENT_RENDER_ROOT_ID)?.remove();
    document.getElementById(SILENT_RENDER_STYLE_ID)?.remove();

    const { scopedRules } = scopePrintCss(parts.styles, `#${SILENT_RENDER_ROOT_ID}`);
    styleEl = document.createElement('style');
    styleEl.id = SILENT_RENDER_STYLE_ID;
    styleEl.textContent = [
      `#${SILENT_RENDER_ROOT_ID} {`,
      '  background: #ffffff;',
      '  color: #000000;',
      '  color-scheme: light;',
      "  font-family: 'Arial', Helvetica, sans-serif;",
      '  box-sizing: border-box;',
      '}',
      scopedRules,
    ]
      .filter(Boolean)
      .join('\n');

    rootEl = document.createElement('div');
    rootEl.id = SILENT_RENDER_ROOT_ID;
    rootEl.setAttribute('aria-hidden', 'true');
    if (parts.bodyStyle) {
      rootEl.setAttribute('style', parts.bodyStyle);
    }
    rootEl.style.position = 'fixed';
    rootEl.style.left = '-10000px';
    rootEl.style.top = '0';
    rootEl.style.background = '#ffffff';
    rootEl.style.color = '#000000';
    rootEl.style.colorScheme = 'light';
    rootEl.style.width = `${spec.widthMm}mm`;
    rootEl.style.pointerEvents = 'none';
    rootEl.style.boxSizing = 'border-box';
    rootEl.innerHTML = parts.bodyHtml;

    document.head.appendChild(styleEl);
    document.body.appendChild(rootEl);

    await waitForAnimationFrame();

    const scrollWidth = Math.max(rootEl.scrollWidth, 1);
    const scrollHeight = Math.max(rootEl.scrollHeight, 1);
    const paperHeightMm =
      spec.kind === 'receipt'
        ? Math.max(40, Math.ceil((scrollHeight / scrollWidth) * spec.widthMm) + 6)
        : (spec.heightMm ?? LETTER_HEIGHT_MM);

    const html2pdf = (await import('html2pdf.js')).default;
    const scale = spec.kind === 'receipt' ? 4 : 3;
    let dataBase64 = '';

    if (format === 'pdf') {
      const worker = html2pdf()
        .set({
          margin: 0,
          image: { type: 'png', quality: 1 },
          html2canvas: { scale, useCORS: true, backgroundColor: '#ffffff' },
          jsPDF: {
            unit: 'mm',
            format: spec.kind === 'receipt' ? [spec.widthMm, paperHeightMm] : 'letter',
            orientation: spec.orientation,
          },
        })
        .from(rootEl);
      const dataUri = (await worker.outputPdf('datauristring')) as string;
      dataBase64 = stripDataUriBase64Prefix(dataUri);
    } else {
      const canvas = (await html2pdf()
        .set({
          margin: 0,
          html2canvas: { scale, useCORS: true, backgroundColor: '#ffffff' },
        })
        .from(rootEl)
        .toCanvas()
        .get('canvas')) as HTMLCanvasElement;
      dataBase64 = stripDataUriBase64Prefix(canvas.toDataURL('image/png'));
    }

    if (!dataBase64) {
      throw new Error('No se pudo generar el contenido para imprimir.');
    }

    return { format, dataBase64, paperHeightMm };
  } finally {
    rootEl?.remove();
    styleEl?.remove();
  }
}

/**
 * Renders and silently prints a remote print job received from mobile/web devices.
 * Never falls back to the browser print dialog; throws a clean Error on failure so the
 * caller can mark the job FAILED in the backend queue.
 */
export async function printHtmlSilentlyForRemoteJob(
  html: string,
  options?: { title?: string; kind?: PrintJobKind },
): Promise<{ printer: string }> {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body || !document.head) {
    throw new Error('El entorno de impresión no está disponible.');
  }

  const config = getDesktopPrinterConfig();
  const spec = resolvePaperSpecForKind(html, options?.kind);
  const parts = extractPrintableParts(html);
  const targetPrinter =
    (spec.kind === 'receipt' ? config.receiptPrinter : config.documentPrinter).trim() || null;
  const jobTitle = options?.title?.trim() || parts.title || 'Documento IWM';

  const rendered = await renderHtmlToSilentPayload(spec, parts);
  const result = await printSilentDesktop({
    format: rendered.format,
    dataBase64: rendered.dataBase64,
    printerName: targetPrinter,
    jobTitle,
    paperWidthMm: spec.widthMm,
    paperHeightMm: rendered.paperHeightMm,
    landscape: spec.orientation === 'landscape',
  });

  if (spec.kind === 'receipt' && config.openCashDrawerOnReceipt) {
    void openDesktopCashDrawer(result.printer).catch(() => undefined);
  }

  return { printer: result.printer };
}

/**
 * Renders the HTML document offscreen into a crisp PDF (macOS) or PNG (Windows) and sends it
 * directly to the native Tauri silent printing command. Automatically falls back to the
 * browser print dialog on any error so printing never blocks the user.
 */
export async function printHtmlSilentlyInDesktop(
  html: string,
  options?: PrintDocumentOptions,
): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body || !document.head) {
    return;
  }

  const config = getDesktopPrinterConfig();
  const spec = extractPaperSpec(html);
  const parts = extractPrintableParts(html);
  const targetPrinter =
    (spec.kind === 'receipt' ? config.receiptPrinter : config.documentPrinter).trim() || null;
  const jobTitle = options?.title?.trim() || parts.title || 'Documento IWM';

  emitPrintToast(
    'info',
    targetPrinter ? `Imprimiendo en ${targetPrinter}…` : 'Enviando a la impresora…',
  );

  let rendered: { format: 'pdf' | 'png'; dataBase64: string; paperHeightMm: number };
  try {
    rendered = await renderHtmlToSilentPayload(spec, parts);
  } catch (error) {
    console.error('[print-document] silent print render failed:', error);
    emitPrintToast('error', 'No se pudo imprimir directo; abriendo diálogo de impresión…');
    printViaBrowserDialog(html, options);
    return;
  }

  try {
    const result = await printSilentDesktop({
      format: rendered.format,
      dataBase64: rendered.dataBase64,
      printerName: targetPrinter,
      jobTitle,
      paperWidthMm: spec.widthMm,
      paperHeightMm: rendered.paperHeightMm,
      landscape: spec.orientation === 'landscape',
    });

    if (spec.kind === 'receipt' && config.openCashDrawerOnReceipt) {
      void openDesktopCashDrawer(result.printer).catch(() => undefined);
    }

    emitPrintToast('success', `Enviado a ${result.printer}`);
  } catch (error) {
    console.error('[print-document] silent print failed:', error);
    emitPrintToast('error', 'No se pudo imprimir directo; abriendo diálogo de impresión…');
    printViaBrowserDialog(html, options);
  }
}

/**
 * Prints an arbitrary standalone HTML document in-place via an isolated #iwm-print-root container
 * and @media print rules, avoiding window.open popups and iframe.contentWindow.print() failures
 * in Tauri macOS WKWebView and Windows WebView2.
 */
export function printViaBrowserDialog(html: string, options?: PrintDocumentOptions): boolean {
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    typeof window.print !== 'function' ||
    !document.body ||
    !document.head
  ) {
    return false;
  }

  // Ensure re-entrancy: tear down any previous active print container cleanly.
  if (activeCleanup) {
    activeCleanup();
  }
  document.getElementById(PRINT_ROOT_ID)?.remove();
  document.getElementById(PRINT_STYLE_ID)?.remove();
  document.documentElement.classList.remove(PRINTING_CLASS);
  document.body.classList.remove(PRINTING_CLASS);

  const parts = extractPrintableParts(html);
  const { pageRules, scopedRules } = scopePrintCss(parts.styles, `#${PRINT_ROOT_ID}`);

  const styleEl = document.createElement('style');
  styleEl.id = PRINT_STYLE_ID;
  styleEl.textContent = [
    pageRules,
    `@media screen { #${PRINT_ROOT_ID} { display: none !important; } }`,
    '@media print {',
    `  html.${PRINTING_CLASS}, body.${PRINTING_CLASS} {`,
    '    margin: 0 !important;',
    '    padding: 0 !important;',
    '    background: #ffffff !important;',
    '    color: #000000 !important;',
    '    color-scheme: light !important;',
    '    min-height: auto !important;',
    '    height: auto !important;',
    '    overflow: visible !important;',
    '    -webkit-print-color-adjust: exact !important;',
    '    print-color-adjust: exact !important;',
    '  }',
    `  body.${PRINTING_CLASS} > :not(#${PRINT_ROOT_ID}) { display: none !important; }`,
    `  #${PRINT_ROOT_ID} {`,
    '    display: block !important;',
    '    position: static !important;',
    '    margin: 0 !important;',
    '    background: #ffffff !important;',
    '    color: #000000 !important;',
    "    font-family: 'Arial', Helvetica, sans-serif;",
    '  }',
    scopedRules,
    '}',
  ]
    .filter(Boolean)
    .join('\n');

  const rootEl = document.createElement('div');
  rootEl.id = PRINT_ROOT_ID;
  rootEl.setAttribute('aria-hidden', 'true');
  if (parts.bodyStyle) {
    rootEl.setAttribute('style', parts.bodyStyle);
  }
  rootEl.innerHTML = parts.bodyHtml;

  const originalTitle = document.title;
  const nextTitle = options?.title?.trim() || parts.title;
  let cleaned = false;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let raf1: number | null = null;
  let raf2: number | null = null;
  let printTimeout: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (activeCleanup === cleanup) activeCleanup = null;
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    if (printTimeout !== null) {
      clearTimeout(printTimeout);
      printTimeout = null;
    }
    if (raf1 !== null && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(raf1);
      raf1 = null;
    }
    if (raf2 !== null && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(raf2);
      raf2 = null;
    }
    if (typeof window.removeEventListener === 'function') {
      window.removeEventListener('afterprint', cleanup);
    }
    rootEl.remove();
    styleEl.remove();
    document.documentElement.classList.remove(PRINTING_CLASS);
    document.body.classList.remove(PRINTING_CLASS);
    if (nextTitle) {
      document.title = originalTitle;
    }
  };

  activeCleanup = cleanup;

  document.head.appendChild(styleEl);
  document.body.appendChild(rootEl);
  document.documentElement.classList.add(PRINTING_CLASS);
  document.body.classList.add(PRINTING_CLASS);
  if (nextTitle) {
    document.title = nextTitle;
  }

  if (typeof window.addEventListener === 'function') {
    window.addEventListener('afterprint', cleanup, { once: true });
  }
  fallbackTimer = setTimeout(cleanup, FALLBACK_CLEANUP_MS);

  const invokePrint = () => {
    if (cleaned) return;
    try {
      window.print();
    } catch {
      cleanup();
    }
  };

  if (typeof window.requestAnimationFrame === 'function') {
    raf1 = window.requestAnimationFrame(() => {
      raf1 = null;
      raf2 = window.requestAnimationFrame(() => {
        raf2 = null;
        invokePrint();
      });
    });
  } else {
    printTimeout = setTimeout(() => {
      printTimeout = null;
      invokePrint();
    }, 16);
  }

  return true;
}

/**
 * Prints an HTML document silently through the native Tauri bridge when running inside the
 * desktop app with direct printing enabled, queues it for the office PC when enabled in web,
 * or falls back to the browser print dialog.
 */
export function printHtmlDocument(html: string, options?: PrintDocumentOptions): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body || !document.head) {
    return false;
  }

  const config = getDesktopPrinterConfig();

  if (hasTauriPrinterBridge() && config.directPrint && !options?.forceDialog) {
    void printHtmlSilentlyInDesktop(html, options);
    return true;
  }

  if (!hasTauriPrinterBridge() && config.webSendToOfficePc && !options?.forceDialog) {
    const spec = extractPaperSpec(html);
    const kind: PrintJobKind = spec.kind === 'receipt' ? 'RECEIPT_THERMAL' : 'DOCUMENT_LETTER';
    const title = options?.title?.trim() || extractPrintableParts(html).title || 'Documento IWM';
    emitPrintToast('info', 'Enviando a PC de oficina…');
    void enqueueRemotePrintJob({
      title,
      kind,
      html,
      sourceDevice: 'WEB',
    })
      .then((result) => {
        emitPrintToast(
          'success',
          result.bridgeOnline
            ? 'Enviado a PC de oficina'
            : 'En cola · PC de oficina desconectada',
        );
      })
      .catch((error) => {
        console.error('[print-document] remote print enqueue failed:', error);
        printViaBrowserDialog(html, options);
      });
    return true;
  }

  return printViaBrowserDialog(html, options);
}
