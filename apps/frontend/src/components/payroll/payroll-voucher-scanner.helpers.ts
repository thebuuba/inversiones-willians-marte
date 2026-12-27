import type { PayrollVoucherScanCandidate, PayrollVoucherScanResult } from '@inversiones/shared';

export interface FrameSample {
  width: number;
  height: number;
  luma: Uint8Array;
  edgeScore: number;
  meanLuma: number;
}

export interface AutoCaptureThresholds {
  minEdgeScore: number;
  maxMotionDelta: number;
  minChangeDelta: number;
  holdMs: number;
  postCaptureCooldownMs: number;
}

export interface AutoCaptureState {
  phase: 'waiting_for_change' | 'aligning' | 'holding';
  stillMs: number;
  lastSample: FrameSample | null;
  lastSampleAt: number;
  lastCapturedSample: FrameSample | null;
  lastCapturedAt: number;
}

export interface AutoCaptureStepResult {
  nextState: AutoCaptureState;
  shouldCapture: boolean;
  progress: number;
  hint: 'swap_voucher' | 'steady' | 'focus_receipt' | 'captured';
}

export type VoucherAutoConfirmDecision =
  | { action: 'auto_confirm'; candidate: PayrollVoucherScanCandidate; amount: number }
  | { action: 'needs_review'; reason: string };

export type VoucherQueueItemStatus =
  | 'queued'
  | 'scanning'
  | 'auto_confirmed'
  | 'confirmed'
  | 'needs_review'
  | 'error';

export interface VoucherQueueSummary {
  total: number;
  pending: number;
  autoConfirmed: number;
  confirmed: number;
  needsReview: number;
  failed: number;
}

export const DEFAULT_AUTO_CAPTURE_THRESHOLDS: AutoCaptureThresholds = {
  minEdgeScore: 6.5,
  maxMotionDelta: 7.5,
  minChangeDelta: 14,
  holdMs: 550,
  postCaptureCooldownMs: 900,
};

export function createInitialAutoCaptureState(): AutoCaptureState {
  return {
    phase: 'aligning',
    stillMs: 0,
    lastSample: null,
    lastSampleAt: 0,
    lastCapturedSample: null,
    lastCapturedAt: 0,
  };
}

export function sampleFrameFromRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): FrameSample {
  const safeWidth = Math.max(0, Math.trunc(width));
  const safeHeight = Math.max(0, Math.trunc(height));
  const pixelCount = safeWidth * safeHeight;
  const luma = new Uint8Array(pixelCount);

  if (pixelCount === 0) {
    return { width: safeWidth, height: safeHeight, luma, edgeScore: 0, meanLuma: 0 };
  }

  let lumaTotal = 0;
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    const offset = pixel * 4;
    const value = Math.round(
      0.299 * (rgba[offset] ?? 0) +
        0.587 * (rgba[offset + 1] ?? 0) +
        0.114 * (rgba[offset + 2] ?? 0),
    );
    luma[pixel] = value;
    lumaTotal += value;
  }

  let edgeTotal = 0;
  let edgeCount = 0;
  for (let y = 0; y < safeHeight; y += 1) {
    for (let x = 0; x < safeWidth; x += 1) {
      const index = y * safeWidth + x;
      if (x + 1 < safeWidth) {
        edgeTotal += Math.abs(luma[index] - luma[index + 1]);
        edgeCount += 1;
      }
      if (y + 1 < safeHeight) {
        edgeTotal += Math.abs(luma[index] - luma[index + safeWidth]);
        edgeCount += 1;
      }
    }
  }

  return {
    width: safeWidth,
    height: safeHeight,
    luma,
    edgeScore: edgeCount > 0 ? edgeTotal / edgeCount : 0,
    meanLuma: lumaTotal / pixelCount,
  };
}

export function computeSampleDiff(a: FrameSample, b: FrameSample): number {
  if (a.width !== b.width || a.height !== b.height || a.luma.length !== b.luma.length) {
    return 255;
  }
  if (a.luma.length === 0) return 255;

  let total = 0;
  for (let index = 0; index < a.luma.length; index += 1) {
    total += Math.abs(a.luma[index] - b.luma[index]);
  }
  return total / a.luma.length;
}

export function stepAutoCapture(
  state: AutoCaptureState,
  sample: FrameSample,
  nowMs: number,
  overrides: Partial<AutoCaptureThresholds> = {},
): AutoCaptureStepResult {
  const thresholds = { ...DEFAULT_AUTO_CAPTURE_THRESHOLDS, ...overrides };
  const dt =
    state.lastSampleAt > 0 ? Math.max(0, Math.min(500, nowMs - state.lastSampleAt)) : 0;
  const sampledState = { ...state, lastSample: sample, lastSampleAt: nowMs };

  if (state.phase === 'waiting_for_change') {
    if (nowMs - state.lastCapturedAt < thresholds.postCaptureCooldownMs) {
      return {
        nextState: sampledState,
        shouldCapture: false,
        progress: 0,
        hint: 'swap_voucher',
      };
    }

    if (
      state.lastCapturedSample &&
      computeSampleDiff(state.lastCapturedSample, sample) < thresholds.minChangeDelta
    ) {
      return {
        nextState: sampledState,
        shouldCapture: false,
        progress: 0,
        hint: 'swap_voucher',
      };
    }

    return {
      nextState: { ...sampledState, phase: 'aligning', stillMs: 0 },
      shouldCapture: false,
      progress: 0,
      hint: 'focus_receipt',
    };
  }

  const capturedDiff = state.lastCapturedSample
    ? computeSampleDiff(state.lastCapturedSample, sample)
    : null;
  const hasReceiptTexture =
    sample.edgeScore >= thresholds.minEdgeScore &&
    sample.meanLuma >= 30 &&
    sample.meanLuma <= 248;
  const isDifferentReceipt = capturedDiff === null || capturedDiff >= thresholds.minChangeDelta;

  if (!hasReceiptTexture || !isDifferentReceipt) {
    return {
      nextState: { ...sampledState, phase: 'aligning', stillMs: 0 },
      shouldCapture: false,
      progress: 0,
      hint: capturedDiff !== null && capturedDiff < thresholds.minChangeDelta
        ? 'swap_voucher'
        : 'focus_receipt',
    };
  }

  const motion = state.lastSample
    ? computeSampleDiff(state.lastSample, sample)
    : thresholds.maxMotionDelta + 1;
  if (motion > thresholds.maxMotionDelta) {
    return {
      nextState: { ...sampledState, phase: 'aligning', stillMs: 0 },
      shouldCapture: false,
      progress: 0,
      hint: 'steady',
    };
  }

  const nextStillMs = state.stillMs + dt;
  if (nextStillMs >= thresholds.holdMs) {
    return {
      nextState: {
        phase: 'waiting_for_change',
        stillMs: 0,
        lastSample: sample,
        lastSampleAt: nowMs,
        lastCapturedSample: sample,
        lastCapturedAt: nowMs,
      },
      shouldCapture: true,
      progress: 1,
      hint: 'captured',
    };
  }

  return {
    nextState: { ...sampledState, phase: 'holding', stillMs: nextStillMs },
    shouldCapture: false,
    progress: Math.min(1, nextStillMs / thresholds.holdMs),
    hint: 'steady',
  };
}

export function markManualCapture(
  state: AutoCaptureState,
  sample: FrameSample | null,
  nowMs: number,
): AutoCaptureState {
  const capturedSample = sample ?? state.lastSample;
  return {
    ...state,
    phase: 'waiting_for_change',
    stillMs: 0,
    lastCapturedSample: capturedSample,
    lastCapturedAt: nowMs,
    lastSample: capturedSample,
    lastSampleAt: nowMs,
  };
}

export function evaluateVoucherAutoConfirm(
  result: PayrollVoucherScanResult,
  confirmedClientIdsInSession: ReadonlySet<number>,
): VoucherAutoConfirmDecision {
  const amount = result.extracted.withdrawnAmount;
  if (amount === null || !Number.isFinite(amount) || amount <= 0) {
    return { action: 'needs_review', reason: 'No se pudo leer el monto retirado.' };
  }
  if (result.extracted.confidence !== 'HIGH') {
    return {
      action: 'needs_review',
      reason: 'Lectura con confianza media o baja — verifica el monto.',
    };
  }
  if (result.matchedCandidates.length === 0) {
    return {
      action: 'needs_review',
      reason: 'No coincide ninguna tarjeta registrada — elige el cliente.',
    };
  }
  if (result.matchedCandidates.length > 1) {
    return {
      action: 'needs_review',
      reason: `${result.matchedCandidates.length} clientes coinciden con esa tarjeta — elige cuál es.`,
    };
  }

  const candidate = result.matchedCandidates[0];
  if (candidate.matchRank !== 'EXACT_BANK_AND_LAST4') {
    return {
      action: 'needs_review',
      reason: 'Coincidencia parcial de tarjeta — confirma el cliente.',
    };
  }
  if (candidate.existingDraftAmount > 0 || confirmedClientIdsInSession.has(candidate.clientId)) {
    return {
      action: 'needs_review',
      reason: 'Este cliente ya tiene un voucher escaneado — elige Sumar o Reemplazar.',
    };
  }

  return { action: 'auto_confirm', candidate, amount };
}

export function summarizeVoucherQueue(
  items: ReadonlyArray<{ status: VoucherQueueItemStatus }>,
): VoucherQueueSummary {
  const summary: VoucherQueueSummary = {
    total: items.length,
    pending: 0,
    autoConfirmed: 0,
    confirmed: 0,
    needsReview: 0,
    failed: 0,
  };

  for (const item of items) {
    if (item.status === 'queued' || item.status === 'scanning') summary.pending += 1;
    if (item.status === 'auto_confirmed') {
      summary.autoConfirmed += 1;
      summary.confirmed += 1;
    }
    if (item.status === 'confirmed') summary.confirmed += 1;
    if (item.status === 'needs_review') summary.needsReview += 1;
    if (item.status === 'error') summary.failed += 1;
  }

  return summary;
}

export function isRetryableVoucherScanError(error: unknown): boolean {
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status === 400 || status === 401 || status === 403 || status === 404 || status === 410 || status === 413) {
    return false;
  }
  if (status === 429 || status === 408 || (typeof status === 'number' && status >= 500)) {
    return true;
  }
  if (status === undefined) return true;
  return false;
}

export function playCaptureBeep(): void {
  if (typeof window === 'undefined') return;

  try {
    const AudioContextConstructor =
      window.AudioContext ??
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextConstructor) return;

    const context = new AudioContextConstructor();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime;
    const end = start + 0.09;

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(880, start);
    oscillator.frequency.setValueAtTime(1320, start + 0.045);
    gain.gain.setValueAtTime(0.08, start);
    gain.gain.setValueAtTime(0.08, start + 0.055);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(end);
    oscillator.addEventListener('ended', () => {
      void context.close();
    });
  } catch {
    // Audio may be unavailable until the browser grants playback after user interaction.
  }
}
