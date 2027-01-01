import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearPrintToast,
  DEFAULT_DESKTOP_PRINTER_CONFIG,
  DESKTOP_PRINTER_CONFIG_CHANGED_EVENT,
  DESKTOP_PRINTER_CONFIG_KEY,
  emitPrintToast,
  ensureDesktopBridgeId,
  getDesktopPrinterConfig,
  hasTauriPrinterBridge,
  listDesktopPrinters,
  openDesktopCashDrawer,
  printSilentDesktop,
  saveDesktopPrinterConfig,
  subscribePrintToast,
  type PrintToast,
} from './desktop-printer.ts';

function createFakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    raw: map,
  };
}

function withFakeWindow(
  fakeWindow: Record<string, unknown> | undefined,
  run: () => void | Promise<void>,
) {
  const hadOwnWindow = Object.hasOwn(globalThis, 'window');
  const prevWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = fakeWindow;
  const restore = () => {
    if (hadOwnWindow) {
      (globalThis as Record<string, unknown>).window = prevWindow;
    } else {
      delete (globalThis as Record<string, unknown>).window;
    }
  };
  try {
    const result = run();
    if (result && typeof (result as Promise<void>).finally === 'function') {
      return (result as Promise<void>).finally(restore);
    }
    restore();
    return result;
  } catch (error) {
    restore();
    throw error;
  }
}

test('getDesktopPrinterConfig returns defaults when SSR, empty, malformed, or wrong-typed', () => {
  withFakeWindow(undefined, () => {
    assert.deepEqual(getDesktopPrinterConfig(), DEFAULT_DESKTOP_PRINTER_CONFIG);
  });

  const localStorage = createFakeStorage();
  withFakeWindow({ localStorage }, () => {
    assert.deepEqual(getDesktopPrinterConfig(), DEFAULT_DESKTOP_PRINTER_CONFIG);

    localStorage.setItem(DESKTOP_PRINTER_CONFIG_KEY, '{broken json');
    assert.deepEqual(getDesktopPrinterConfig(), DEFAULT_DESKTOP_PRINTER_CONFIG);

    localStorage.setItem(
      DESKTOP_PRINTER_CONFIG_KEY,
      JSON.stringify({
        directPrint: 'yes',
        receiptPrinter: '  EPSON_TM  ',
        documentPrinter: 123,
        openCashDrawerOnReceipt: true,
        remotePrintServer: 'maybe',
        bridgeName: '   ',
        bridgeId: '  bridge-123  ',
        webSendToOfficePc: 'no',
      }),
    );
    assert.deepEqual(getDesktopPrinterConfig(), {
      directPrint: true,
      receiptPrinter: 'EPSON_TM',
      documentPrinter: '',
      openCashDrawerOnReceipt: true,
      remotePrintServer: true,
      bridgeName: 'PC Oficina',
      bridgeId: 'bridge-123',
      webSendToOfficePc: false,
    });
  });
});

test('saveDesktopPrinterConfig merges patches, normalizes values, emits change event, and persists to localStorage', () => {
  const localStorage = createFakeStorage();
  const dispatched: string[] = [];
  withFakeWindow(
    {
      localStorage,
      dispatchEvent: (event: { type?: string }) => {
        dispatched.push(String(event?.type ?? ''));
        return true;
      },
    },
    () => {
      const first = saveDesktopPrinterConfig({
        receiptPrinter: '  Thermal 80mm  ',
        openCashDrawerOnReceipt: true,
        bridgeName: '  Caja Principal  ',
        remotePrintServer: false,
      });
      assert.deepEqual(first, {
        directPrint: true,
        receiptPrinter: 'Thermal 80mm',
        documentPrinter: '',
        openCashDrawerOnReceipt: true,
        remotePrintServer: false,
        bridgeName: 'Caja Principal',
        bridgeId: '',
        webSendToOfficePc: false,
      });

      const second = saveDesktopPrinterConfig({
        directPrint: false,
        documentPrinter: 'HP LaserJet',
        webSendToOfficePc: true,
      });
      assert.deepEqual(second, {
        directPrint: false,
        receiptPrinter: 'Thermal 80mm',
        documentPrinter: 'HP LaserJet',
        openCashDrawerOnReceipt: true,
        remotePrintServer: false,
        bridgeName: 'Caja Principal',
        bridgeId: '',
        webSendToOfficePc: true,
      });

      const raw = JSON.parse(localStorage.getItem(DESKTOP_PRINTER_CONFIG_KEY) ?? '{}');
      assert.deepEqual(raw, second);
      assert.deepEqual(dispatched, [
        DESKTOP_PRINTER_CONFIG_CHANGED_EVENT,
        DESKTOP_PRINTER_CONFIG_CHANGED_EVENT,
      ]);

      const bridgeId = ensureDesktopBridgeId();
      assert.ok(bridgeId.length > 0);
      assert.equal(ensureDesktopBridgeId(), bridgeId);
    },
  );
});

test('hasTauriPrinterBridge reflects window.__TAURI__.core.invoke availability', () => {
  withFakeWindow(undefined, () => {
    assert.equal(hasTauriPrinterBridge(), false);
  });
  withFakeWindow({}, () => {
    assert.equal(hasTauriPrinterBridge(), false);
  });
  withFakeWindow({ __TAURI__: { core: {} } }, () => {
    assert.equal(hasTauriPrinterBridge(), false);
  });
  withFakeWindow({ __TAURI__: { core: { invoke: async () => null } } }, () => {
    assert.equal(hasTauriPrinterBridge(), true);
  });
});

test('listDesktopPrinters, printSilentDesktop, and openDesktopCashDrawer invoke Tauri commands', async () => {
  const calls: Array<{ cmd: string; args?: Record<string, unknown> }> = [];
  const invoke = async (cmd: string, args?: Record<string, unknown>) => {
    calls.push({ cmd, args });
    if (cmd === 'list_desktop_printers') {
      return [
        { name: 'EPSON_L3150_Series', isDefault: true },
        { name: '  TM_T20III  ', isDefault: false },
        { name: '', isDefault: false },
        null,
      ];
    }
    if (cmd === 'print_silent') {
      return { printer: 'TM_T20III', jobId: 'job-42' };
    }
    if (cmd === 'open_cash_drawer') {
      return 'TM_T20III';
    }
    throw new Error(`Unexpected command: ${cmd}`);
  };

  await withFakeWindow({ __TAURI__: { core: { invoke } } }, async () => {
    const printers = await listDesktopPrinters();
    assert.deepEqual(printers, [
      { name: 'EPSON_L3150_Series', isDefault: true },
      { name: 'TM_T20III', isDefault: false },
    ]);

    const request = {
      format: 'pdf' as const,
      dataBase64: 'JVBERi0xLjQ=',
      printerName: 'TM_T20III',
      jobTitle: 'Recibo #12',
      paperWidthMm: 76,
      paperHeightMm: 140,
      landscape: false,
    };
    const result = await printSilentDesktop(request);
    assert.deepEqual(result, { printer: 'TM_T20III', jobId: 'job-42' });

    const drawerDefault = await openDesktopCashDrawer('   ');
    assert.equal(drawerDefault, 'TM_T20III');
    const drawerNamed = await openDesktopCashDrawer('  TM_T20III ');
    assert.equal(drawerNamed, 'TM_T20III');
  });

  assert.deepEqual(calls, [
    { cmd: 'list_desktop_printers', args: undefined },
    {
      cmd: 'print_silent',
      args: {
        request: {
          format: 'pdf',
          dataBase64: 'JVBERi0xLjQ=',
          printerName: 'TM_T20III',
          jobTitle: 'Recibo #12',
          paperWidthMm: 76,
          paperHeightMm: 140,
          landscape: false,
        },
      },
    },
    { cmd: 'open_cash_drawer', args: { printerName: null } },
    { cmd: 'open_cash_drawer', args: { printerName: 'TM_T20III' } },
  ]);
});

test('bridge helpers reject cleanly when Tauri bridge is unavailable', async () => {
  await withFakeWindow({}, async () => {
    await assert.rejects(() => listDesktopPrinters());
    await assert.rejects(() =>
      printSilentDesktop({ format: 'png', dataBase64: 'iVBORw0KGgo=' }),
    );
    await assert.rejects(() => openDesktopCashDrawer());
  });
});

test('toast event bus publishes updates, delivers active toast, supports unsubscribe, and auto-clears', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  clearPrintToast();

  const received: Array<PrintToast | null> = [];
  const unsubscribe = subscribePrintToast((toast) => {
    received.push(toast);
  });

  emitPrintToast('info', 'Enviando a la impresora…');
  assert.equal(received.length, 1);
  assert.equal(received[0]?.tone, 'info');
  assert.equal(received[0]?.message, 'Enviando a la impresora…');
  const firstId = received[0]?.id ?? 0;

  // Late subscriber immediately receives the active toast.
  const lateReceived: Array<PrintToast | null> = [];
  const unsubscribeLate = subscribePrintToast((toast) => {
    lateReceived.push(toast);
  });
  assert.equal(lateReceived.length, 1);
  assert.equal(lateReceived[0]?.id, firstId);
  unsubscribeLate();

  // info clears after 8000ms.
  t.mock.timers.tick(7999);
  assert.equal(received.length, 1);
  t.mock.timers.tick(1);
  assert.equal(received.at(-1), null);

  // success clears after 3200ms.
  emitPrintToast('success', 'Enviado a EPSON');
  assert.equal(received.at(-1)?.tone, 'success');
  assert.ok((received.at(-1)?.id ?? 0) > firstId);
  t.mock.timers.tick(3199);
  assert.equal(received.at(-1)?.tone, 'success');
  t.mock.timers.tick(1);
  assert.equal(received.at(-1), null);

  // error clears after 3200ms and stops notifying after unsubscribe.
  emitPrintToast('error', 'Error de impresora');
  assert.equal(received.at(-1)?.tone, 'error');
  unsubscribe();
  const countAfterUnsubscribe = received.length;
  emitPrintToast('success', 'Otro trabajo');
  assert.equal(received.length, countAfterUnsubscribe);

  clearPrintToast();
});
