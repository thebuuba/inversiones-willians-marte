import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  extractPaperSpec,
  extractPrintableParts,
  PRINT_ROOT_ID,
  PRINT_STYLE_ID,
  PRINTING_CLASS,
  printHtmlDocument,
  scopePrintCss,
} from './print-document.ts';
import { DESKTOP_PRINTER_CONFIG_KEY } from './desktop-printer.ts';

function createFakeDom() {
  class FakeClassList {
    private set = new Set<string>();
    add(value: string) {
      this.set.add(value);
    }
    remove(value: string) {
      this.set.delete(value);
    }
    contains(value: string) {
      return this.set.has(value);
    }
  }

  class FakeElement {
    tagName: string;
    id = '';
    textContent = '';
    innerHTML = '';
    attrs = new Map<string, string>();
    children: FakeElement[] = [];
    parent: FakeElement | null = null;
    classList = new FakeClassList();

    constructor(tagName: string) {
      this.tagName = tagName.toUpperCase();
    }

    setAttribute(name: string, value: string) {
      this.attrs.set(name.toLowerCase(), value);
      if (name.toLowerCase() === 'id') this.id = value;
    }

    getAttribute(name: string) {
      return this.attrs.get(name.toLowerCase()) ?? null;
    }

    appendChild(child: FakeElement) {
      child.parent = this;
      this.children.push(child);
      return child;
    }

    remove() {
      if (!this.parent) return;
      this.parent.children = this.parent.children.filter((item) => item !== this);
      this.parent = null;
    }
  }

  const head = new FakeElement('head');
  const body = new FakeElement('body');
  const documentElement = new FakeElement('html');
  documentElement.appendChild(head);
  documentElement.appendChild(body);

  const findById = (node: FakeElement, id: string): FakeElement | null => {
    if (node.id === id) return node;
    for (const child of node.children) {
      const found = findById(child, id);
      if (found) return found;
    }
    return null;
  };

  const listeners = new Map<string, Array<{ handler: () => void; once: boolean }>>();
  const rafQueue = new Map<number, () => void>();
  let nextRafId = 1;
  let printCalls = 0;

  const fakeDocument = {
    title: 'App Title',
    head,
    body,
    documentElement,
    createElement: (tag: string) => new FakeElement(tag),
    getElementById: (id: string) => findById(documentElement, id),
  };

  const fakeWindow = {
    print: () => {
      printCalls += 1;
    },
    addEventListener: (event: string, handler: () => void, opts?: { once?: boolean }) => {
      const list = listeners.get(event) ?? [];
      list.push({ handler, once: Boolean(opts?.once) });
      listeners.set(event, list);
    },
    removeEventListener: (event: string, handler: () => void) => {
      const list = listeners.get(event);
      if (!list) return;
      listeners.set(
        event,
        list.filter((entry) => entry.handler !== handler),
      );
    },
    requestAnimationFrame: (cb: () => void) => {
      const id = nextRafId++;
      rafQueue.set(id, cb);
      return id;
    },
    cancelAnimationFrame: (id: number) => {
      rafQueue.delete(id);
    },
    dispatch: (event: string) => {
      const list = [...(listeners.get(event) ?? [])];
      for (const entry of list) {
        if (entry.once) fakeWindow.removeEventListener(event, entry.handler);
        entry.handler();
      }
    },
    flushRaf: () => {
      const pending = [...rafQueue.entries()];
      rafQueue.clear();
      for (const [, cb] of pending) cb();
    },
    get printCalls() {
      return printCalls;
    },
  };

  return { fakeWindow, fakeDocument, head, body, documentElement };
}

test('extractPrintableParts extracts title, styles, body markup, inline body style and strips scripts', () => {
  const html = `<!doctype html>
  <html lang="es">
    <head>
      <meta charset="utf-8">
      <title>Recibo #55 &amp; Clientes</title>
      <style>@page { size: 76mm auto; margin: 0; }</style>
      <style>body { color: #000000; }</style>
    </head>
    <body style="width: 76mm; margin: 0 auto;">
      <main><h1>Recibo</h1><script>alert('xss')</script><script src="bad.js" /><p>OK</p></main>
    </body>
  </html>`;

  const parts = extractPrintableParts(html);
  assert.equal(parts.title, 'Recibo #55 & Clientes');
  assert.equal(parts.bodyStyle, 'width: 76mm; margin: 0 auto;');
  assert.match(parts.styles, /@page \{ size: 76mm auto; margin: 0; \}/);
  assert.match(parts.styles, /body \{ color: #000000; \}/);
  assert.match(parts.bodyHtml, /<main><h1>Recibo<\/h1><p>OK<\/p><\/main>/);
  assert.doesNotMatch(parts.bodyHtml, /<script/i);
});

test('extractPrintableParts handles bare HTML fragments and removes scripts', () => {
  const parts = extractPrintableParts('<div>Hola</div><script>bad()</script>');
  assert.equal(parts.title, null);
  assert.equal(parts.styles, '');
  assert.equal(parts.bodyStyle, '');
  assert.equal(parts.bodyHtml, '<div>Hola</div>');
});

test('scopePrintCss preserves @page rules, strips comments, and scopes selectors cleanly', () => {
  const css = `
    /* thermal setup */
    @page { size: 76mm auto; margin: 0; }
    @page :first { margin-top: 0; }
    * { box-sizing: border-box; }
    html, body, :root { margin: 0; padding: 0; width: 76mm; color: #000000; }
    body > .sheet { padding: 4mm; }
    body .row { display: flex; }
    html .meta { text-align: right; }
    .body-note::before { content: "/* keep } literal */"; }
    table, td { border-collapse: collapse; }
    @media print {
      body { -webkit-print-color-adjust: exact; }
      .no-break { break-inside: avoid; }
    }
    @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
    @font-face { font-family: 'Test'; src: local('Arial'); }
  `;

  const { pageRules, scopedRules } = scopePrintCss(css);

  assert.match(pageRules, /@page \{ size: 76mm auto; margin: 0; \}/);
  assert.match(pageRules, /@page :first \{ margin-top: 0; \}/);
  assert.doesNotMatch(scopedRules, /@page/);
  assert.doesNotMatch(scopedRules, /thermal setup/);

  assert.match(scopedRules, /#iwm-print-root, #iwm-print-root \* \{ box-sizing: border-box; \}/);
  assert.match(scopedRules, /#iwm-print-root \{ margin: 0; padding: 0; width: 76mm; color: #000000; \}/);
  assert.doesNotMatch(scopedRules, /#iwm-print-root, #iwm-print-root \{/);
  assert.match(scopedRules, /#iwm-print-root > \.sheet \{ padding: 4mm; \}/);
  assert.match(scopedRules, /#iwm-print-root \.row \{ display: flex; \}/);
  assert.match(scopedRules, /#iwm-print-root \.meta \{ text-align: right; \}/);
  assert.match(scopedRules, /#iwm-print-root \.body-note::before \{ content: "\/\* keep \} literal \*\/"; \}/);
  assert.match(scopedRules, /#iwm-print-root table, #iwm-print-root td \{ border-collapse: collapse; \}/);
  assert.match(scopedRules, /#iwm-print-root \{ -webkit-print-color-adjust: exact; \}/);
  assert.match(scopedRules, /#iwm-print-root \.no-break \{ break-inside: avoid; \}/);
  assert.match(scopedRules, /@keyframes spin \{/);
  assert.match(scopedRules, /@font-face \{/);
});

test('scopePrintCss supports Letter portrait and landscape rules and nested @media', () => {
  const portrait = scopePrintCss('@page { size: letter portrait; margin: 14mm; } .sheet { min-height: 247mm; }');
  assert.match(portrait.pageRules, /@page \{ size: letter portrait; margin: 14mm; \}/);
  assert.match(portrait.scopedRules, /#iwm-print-root \.sheet \{ min-height: 247mm; \}/);

  const landscape = scopePrintCss('@page { size: letter landscape; margin: 12mm; } @media screen { .paper { display: none; } }');
  assert.match(landscape.pageRules, /@page \{ size: letter landscape; margin: 12mm; \}/);
  assert.match(landscape.scopedRules, /@media screen \{ #iwm-print-root \.paper \{ display: none; \} \}/);
});

test('printHtmlDocument returns false when window or document is unavailable', () => {
  assert.equal(printHtmlDocument('<p>No DOM</p>'), false);
});

test('printHtmlDocument injects isolated DOM, swaps title, prints after 2 rAFs, cleans up on afterprint, and is re-entrant', () => {
  const hadOwnWindow = Object.hasOwn(globalThis, 'window');
  const hadOwnDocument = Object.hasOwn(globalThis, 'document');
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const { fakeWindow, fakeDocument, head, body, documentElement } = createFakeDom();

  (globalThis as Record<string, unknown>).window = fakeWindow;
  (globalThis as Record<string, unknown>).document = fakeDocument;

  try {
    const html1 = `<!doctype html><html><head><title>Doc 1</title><style>@page { size: 76mm auto; margin: 0; } body { width: 76mm; }</style></head><body style="padding: 0;"><div class="ticket">Primero</div><script>evil()</script></body></html>`;
    const html2 = `<!doctype html><html><head><title>Doc 2</title><style>@page { size: letter portrait; margin: 14mm; }</style></head><body><div class="sheet">Segundo</div></body></html>`;

    assert.equal(printHtmlDocument(html1), true);
    assert.equal(fakeDocument.title, 'Doc 1');
    assert.equal(documentElement.classList.contains(PRINTING_CLASS), true);
    assert.equal(body.classList.contains(PRINTING_CLASS), true);

    const style1 = fakeDocument.getElementById(PRINT_STYLE_ID);
    const root1 = fakeDocument.getElementById(PRINT_ROOT_ID);
    assert.ok(style1 && root1);
    assert.equal(root1.getAttribute('aria-hidden'), 'true');
    assert.equal(root1.getAttribute('style'), 'padding: 0;');
    assert.match(root1.innerHTML, /Primero/);
    assert.doesNotMatch(root1.innerHTML, /<script/i);
    assert.match(style1.textContent, /@page \{ size: 76mm auto; margin: 0; \}/);
    assert.match(style1.textContent, /@media screen \{ #iwm-print-root \{ display: none !important; \} \}/);
    assert.match(style1.textContent, /body\.iwm-printing > :not\(#iwm-print-root\) \{ display: none !important; \}/);

    // Calling again before print fires tears down Doc 1 and cancels its pending rAF.
    assert.equal(printHtmlDocument(html2, { title: 'Custom Title' }), true);
    assert.equal(fakeDocument.title, 'Custom Title');
    assert.equal(head.children.filter((el) => el.id === PRINT_STYLE_ID).length, 1);
    assert.equal(body.children.filter((el) => el.id === PRINT_ROOT_ID).length, 1);
    const root2 = fakeDocument.getElementById(PRINT_ROOT_ID);
    assert.ok(root2);
    assert.match(root2.innerHTML, /Segundo/);

    // Not printed yet until 2 animation frames elapse.
    assert.equal(fakeWindow.printCalls, 0);
    fakeWindow.flushRaf();
    assert.equal(fakeWindow.printCalls, 0);
    fakeWindow.flushRaf();
    assert.equal(fakeWindow.printCalls, 1);

    // afterprint cleans up DOM, classes, and restores the original document title.
    fakeWindow.dispatch('afterprint');
    assert.equal(fakeDocument.getElementById(PRINT_STYLE_ID), null);
    assert.equal(fakeDocument.getElementById(PRINT_ROOT_ID), null);
    assert.equal(documentElement.classList.contains(PRINTING_CLASS), false);
    assert.equal(body.classList.contains(PRINTING_CLASS), false);
    assert.equal(fakeDocument.title, 'App Title');
  } finally {
    if (hadOwnWindow) {
      (globalThis as Record<string, unknown>).window = prevWindow;
    } else {
      delete (globalThis as Record<string, unknown>).window;
    }
    if (hadOwnDocument) {
      (globalThis as Record<string, unknown>).document = prevDocument;
    } else {
      delete (globalThis as Record<string, unknown>).document;
    }
  }
});

test('extractPaperSpec detects thermal receipts, letter orientations, and fallbacks', () => {
  assert.deepEqual(
    extractPaperSpec('<style>@page { size: 76mm auto; margin: 0; }</style><div>Ticket</div>'),
    { kind: 'receipt', widthMm: 76, heightMm: null, orientation: 'portrait' },
  );

  assert.deepEqual(
    extractPaperSpec('<style>@PAGE { SIZE: 80MM AUTO; MARGIN: 0; }</style><div>Ticket</div>'),
    { kind: 'receipt', widthMm: 80, heightMm: null, orientation: 'portrait' },
  );

  assert.deepEqual(
    extractPaperSpec('<style>@page { size: 58mm auto; }</style><div>Mini</div>'),
    { kind: 'receipt', widthMm: 58, heightMm: null, orientation: 'portrait' },
  );

  assert.deepEqual(
    extractPaperSpec('<style>@page { size: letter; margin: 14mm; }</style><div>Hoja</div>'),
    { kind: 'document', widthMm: 215.9, heightMm: 279.4, orientation: 'portrait' },
  );

  assert.deepEqual(
    extractPaperSpec('<style>@page { size: letter portrait; margin: 14mm; }</style><div>Hoja</div>'),
    { kind: 'document', widthMm: 215.9, heightMm: 279.4, orientation: 'portrait' },
  );

  assert.deepEqual(
    extractPaperSpec('<style>@page { size: letter landscape; margin: 12mm; }</style><div>Tabla</div>'),
    { kind: 'document', widthMm: 279.4, heightMm: 215.9, orientation: 'landscape' },
  );

  assert.deepEqual(
    extractPaperSpec('<style>.receipt { padding: 8px; }</style><div class="receipt">Nómina</div>'),
    { kind: 'receipt', widthMm: 80, heightMm: null, orientation: 'portrait' },
  );

  assert.deepEqual(
    extractPaperSpec('<div style="width: 300px;">Comprobante</div>'),
    { kind: 'receipt', widthMm: 80, heightMm: null, orientation: 'portrait' },
  );

  assert.deepEqual(
    extractPaperSpec('<div>Reporte estándar</div>'),
    { kind: 'document', widthMm: 215.9, heightMm: 279.4, orientation: 'portrait' },
  );
});

test('printHtmlDocument uses browser dialog when forceDialog is true or directPrint is false', () => {
  const hadOwnWindow = Object.hasOwn(globalThis, 'window');
  const hadOwnDocument = Object.hasOwn(globalThis, 'document');
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const { fakeWindow, fakeDocument } = createFakeDom();

  const storage = new Map<string, string>();
  const invokeCalls: string[] = [];

  (fakeWindow as unknown as Record<string, unknown>).localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  };
  (fakeWindow as unknown as Record<string, unknown>).__TAURI__ = {
    core: {
      invoke: async (cmd: string) => {
        invokeCalls.push(cmd);
        return { printer: 'Default', jobId: '1' };
      },
    },
  };

  (globalThis as Record<string, unknown>).window = fakeWindow;
  (globalThis as Record<string, unknown>).document = fakeDocument;

  try {
    const html = '<html><head><style>@page { size: 76mm auto; }</style></head><body><p>OK</p></body></html>';

    // forceDialog bypasses the native Tauri silent print bridge even when directPrint is true.
    assert.equal(printHtmlDocument(html, { forceDialog: true }), true);
    fakeWindow.flushRaf();
    fakeWindow.flushRaf();
    assert.equal(fakeWindow.printCalls, 1);
    assert.deepEqual(invokeCalls, []);
    fakeWindow.dispatch('afterprint');

    // directPrint === false also routes through the browser dialog.
    storage.set(
      DESKTOP_PRINTER_CONFIG_KEY,
      JSON.stringify({ directPrint: false, receiptPrinter: '', documentPrinter: '', openCashDrawerOnReceipt: false }),
    );
    assert.equal(printHtmlDocument(html), true);
    fakeWindow.flushRaf();
    fakeWindow.flushRaf();
    assert.equal(fakeWindow.printCalls, 2);
    assert.deepEqual(invokeCalls, []);
    fakeWindow.dispatch('afterprint');
  } finally {
    if (hadOwnWindow) {
      (globalThis as Record<string, unknown>).window = prevWindow;
    } else {
      delete (globalThis as Record<string, unknown>).window;
    }
    if (hadOwnDocument) {
      (globalThis as Record<string, unknown>).document = prevDocument;
    } else {
      delete (globalThis as Record<string, unknown>).document;
    }
  }
});

test('print engine never uses window.open or iframe printing', () => {
  const engineSource = readFileSync(new URL('./print-document.ts', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
  assert.doesNotMatch(engineSource, /window\.open\(/);
  assert.doesNotMatch(engineSource, /createElement\(['"]iframe['"]\)/);
  assert.doesNotMatch(engineSource, /contentWindow/);
});
