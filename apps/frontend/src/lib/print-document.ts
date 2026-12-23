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

export interface PrintDocumentOptions {
  title?: string;
}

export const PRINT_ROOT_ID = 'iwm-print-root';
export const PRINT_STYLE_ID = 'iwm-print-style';
export const PRINTING_CLASS = 'iwm-printing';
const FALLBACK_CLEANUP_MS = 60_000;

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
 * Prints an arbitrary standalone HTML document in-place via an isolated #iwm-print-root container
 * and @media print rules, avoiding window.open popups and iframe.contentWindow.print() failures
 * in Tauri macOS WKWebView and Windows WebView2.
 */
export function printHtmlDocument(html: string, options?: PrintDocumentOptions): boolean {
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
