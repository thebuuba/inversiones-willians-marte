import assert from 'node:assert/strict';
import test from 'node:test';
import type { PayrollVoucherScanCandidate, PayrollVoucherScanResult } from '@inversiones/shared';
import {
  createInitialAutoCaptureState,
  evaluateVoucherAutoConfirm,
  isRetryableVoucherScanError,
  sampleFrameFromRgba,
  stepAutoCapture,
  summarizeVoucherQueue,
} from './payroll-voucher-scanner.helpers.ts';

function makeRgba(width: number, height: number, valueAt: (x: number, y: number) => number) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const value = valueAt(x, y);
      rgba[offset] = value;
      rgba[offset + 1] = value;
      rgba[offset + 2] = value;
      rgba[offset + 3] = 255;
    }
  }
  return rgba;
}

function makeCandidate(
  overrides: Partial<PayrollVoucherScanCandidate> = {},
): PayrollVoucherScanCandidate {
  return {
    clientId: 7,
    clientName: 'Ana Pérez',
    cardId: 'card-7',
    bank: 'Banreservas',
    last4: '4821',
    expectedTotal: 5000,
    existingDraftAmount: 0,
    existingScanCount: 0,
    matchRank: 'EXACT_BANK_AND_LAST4',
    ...overrides,
  };
}

function makeScanResult(
  overrides: Partial<PayrollVoucherScanResult['extracted']> = {},
  candidates: PayrollVoucherScanCandidate[] = [makeCandidate()],
): PayrollVoucherScanResult {
  return {
    extracted: {
      bank: 'Banreservas',
      last4: '4821',
      withdrawnAmount: 5000,
      availableBalance: 120,
      transactionDate: '2026-12-27',
      confidence: 'HIGH',
      summary: 'Retiro de nómina',
      ...overrides,
    },
    matchedCandidates: candidates,
    allRunClients: candidates,
  };
}

test('sampleFrameFromRgba distinguishes a blank surface from a striped receipt', () => {
  const blank = sampleFrameFromRgba(makeRgba(8, 8, () => 180), 8, 8);
  const striped = sampleFrameFromRgba(makeRgba(8, 8, (x) => (x % 2 === 0 ? 40 : 230)), 8, 8);

  assert.equal(blank.meanLuma, 180);
  assert.equal(blank.edgeScore, 0);
  assert.ok(striped.edgeScore > 50);
  assert.ok(striped.edgeScore > blank.edgeScore);
});

test('stepAutoCapture captures once per steady receipt and rearms only after a swap', () => {
  const thresholds = {
    minEdgeScore: 6.5,
    maxMotionDelta: 7.5,
    minChangeDelta: 14,
    holdMs: 100,
    postCaptureCooldownMs: 50,
  };
  const receiptA = sampleFrameFromRgba(
    makeRgba(8, 8, (x) => (x % 2 === 0 ? 50 : 210)),
    8,
    8,
  );
  const receiptB = sampleFrameFromRgba(
    makeRgba(8, 8, (x) => (x % 2 === 0 ? 90 : 250)),
    8,
    8,
  );

  let state = createInitialAutoCaptureState();
  let step = stepAutoCapture(state, receiptA, 1_000, thresholds);
  assert.equal(step.shouldCapture, false);
  state = step.nextState;

  step = stepAutoCapture(state, receiptA, 1_050, thresholds);
  assert.equal(step.progress, 0.5);
  state = step.nextState;

  step = stepAutoCapture(state, receiptA, 1_100, thresholds);
  assert.equal(step.shouldCapture, true);
  assert.equal(step.hint, 'captured');
  state = step.nextState;

  step = stepAutoCapture(state, receiptA, 1_200, thresholds);
  assert.equal(step.shouldCapture, false);
  assert.equal(step.nextState.phase, 'waiting_for_change');
  assert.equal(step.hint, 'swap_voucher');
  state = step.nextState;

  step = stepAutoCapture(state, receiptB, 1_250, thresholds);
  assert.equal(step.shouldCapture, false);
  assert.equal(step.nextState.phase, 'aligning');
  state = step.nextState;

  step = stepAutoCapture(state, receiptB, 1_300, thresholds);
  assert.equal(step.shouldCapture, false);
  state = step.nextState;

  step = stepAutoCapture(state, receiptB, 1_350, thresholds);
  assert.equal(step.shouldCapture, true);
  assert.equal(step.nextState.phase, 'waiting_for_change');
});

test('evaluateVoucherAutoConfirm auto-confirms an unambiguous high-confidence scan', () => {
  const candidate = makeCandidate();
  assert.deepEqual(evaluateVoucherAutoConfirm(makeScanResult({}, [candidate]), new Set()), {
    action: 'auto_confirm',
    candidate,
    amount: 5000,
  });
});

test('evaluateVoucherAutoConfirm sends unsafe or ambiguous scans to review', () => {
  const cases: Array<[PayrollVoucherScanResult, ReadonlySet<number>]> = [
    [makeScanResult({ confidence: 'MEDIUM' }), new Set()],
    [makeScanResult({}, [makeCandidate({ matchRank: 'LAST4_ONLY' })]), new Set()],
    [makeScanResult({}, [makeCandidate(), makeCandidate({ clientId: 8 })]), new Set()],
    [makeScanResult({ withdrawnAmount: null }), new Set()],
    [makeScanResult({}, [makeCandidate({ existingDraftAmount: 100 })]), new Set()],
    [makeScanResult(), new Set([7])],
  ];

  for (const [result, confirmedIds] of cases) {
    assert.equal(evaluateVoucherAutoConfirm(result, confirmedIds).action, 'needs_review');
  }
});

test('summarizeVoucherQueue counts pending, confirmed, review and failed items', () => {
  assert.deepEqual(
    summarizeVoucherQueue([
      { status: 'queued' },
      { status: 'scanning' },
      { status: 'auto_confirmed' },
      { status: 'confirmed' },
      { status: 'needs_review' },
      { status: 'error' },
    ]),
    {
      total: 6,
      pending: 2,
      autoConfirmed: 1,
      confirmed: 2,
      needsReview: 1,
      failed: 1,
    },
  );
});

test('isRetryableVoucherScanError classifies transient and terminal errors', () => {
  for (const status of [429, 503]) {
    assert.equal(isRetryableVoucherScanError({ response: { status } }), true);
  }
  assert.equal(isRetryableVoucherScanError(new TypeError('Network error')), true);

  for (const status of [404, 410, 403, 400]) {
    assert.equal(isRetryableVoucherScanError({ response: { status } }), false);
  }
});
