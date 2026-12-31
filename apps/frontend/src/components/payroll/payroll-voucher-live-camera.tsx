'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CameraOff,
  CheckCircle2,
  Hand,
  ImagePlus,
  Loader2,
  TriangleAlert,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  createInitialAutoCaptureState,
  markManualCapture,
  playCaptureBeep,
  sampleFrameFromRgba,
  stepAutoCapture,
  type AutoCaptureState,
  type VoucherQueueSummary,
} from './payroll-voucher-scanner.helpers';

export interface PayrollVoucherLiveCameraProps {
  runTitle: string;
  queueSummary: VoucherQueueSummary;
  confirmedTotal: number;
  lastToastText?: string;
  onCaptureFile: (file: File) => void;
  onOpenGallery: () => void;
  onOpenReview: () => void;
  onClose: () => void;
}

type CameraStatus = 'starting' | 'ready' | 'denied' | 'unavailable';
type AutoHint = 'swap_voucher' | 'steady' | 'focus_receipt' | 'captured';

const ANALYSIS_WIDTH = 64;
const ANALYSIS_HEIGHT = 48;
const ANALYSIS_INTERVAL_MS = 160;
const MAX_CAPTURE_DIMENSION = 1600;
const JPEG_QUALITY = 0.86;
const FLASH_DURATION_MS = 180;
const CAPTURED_BADGE_DURATION_MS = 1100;

export function supportsLiveVoucherCamera(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia);
}

export function PayrollVoucherLiveCamera({
  runTitle,
  queueSummary,
  confirmedTotal,
  lastToastText,
  onCaptureFile,
  onOpenGallery,
  onOpenReview,
  onClose,
}: PayrollVoucherLiveCameraProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const analysisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const autoStateRef = useRef<AutoCaptureState>(createInitialAutoCaptureState());
  const lastSampleRef = useRef<ReturnType<typeof sampleFrameFromRgba> | null>(null);
  const encodingRef = useRef(false);
  const flashTimerRef = useRef<number | null>(null);
  const badgeTimerRef = useRef<number | null>(null);
  const soundEnabledRef = useRef(true);
  const onCaptureFileRef = useRef(onCaptureFile);

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>(() =>
    supportsLiveVoucherCamera() ? 'starting' : 'unavailable',
  );
  const [autoMode, setAutoMode] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [flashing, setFlashing] = useState(false);
  const [showCapturedBadge, setShowCapturedBadge] = useState(false);
  const [progress, setProgress] = useState(0);
  const [hint, setHint] = useState<AutoHint>('focus_receipt');

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    onCaptureFileRef.current = onCaptureFile;
  }, [onCaptureFile]);

  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    const video = videoRef.current;
    if (video) {
      video.srcObject = null;
    }
  }, []);

  const triggerCaptureFeedback = useCallback(() => {
    setFlashing(true);
    setShowCapturedBadge(true);

    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setFlashing(false);
      flashTimerRef.current = null;
    }, FLASH_DURATION_MS);

    if (badgeTimerRef.current !== null) {
      window.clearTimeout(badgeTimerRef.current);
    }
    badgeTimerRef.current = window.setTimeout(() => {
      setShowCapturedBadge(false);
      badgeTimerRef.current = null;
    }, CAPTURED_BADGE_DURATION_MS);

    if (soundEnabledRef.current) {
      try {
        playCaptureBeep();
      } catch {
        // Audio playback may be blocked by browser policy.
      }
    }

    try {
      navigator.vibrate?.(35);
    } catch {
      // Vibration API is optional on iOS Safari.
    }
  }, []);

  const sampleCurrentFrame = useCallback((): ReturnType<typeof sampleFrameFromRgba> | null => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return null;
    }

    let canvas = analysisCanvasRef.current;
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.width = ANALYSIS_WIDTH;
      canvas.height = ANALYSIS_HEIGHT;
      analysisCanvasRef.current = canvas;
    }

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    const cropW = video.videoWidth * 0.7;
    const cropH = video.videoHeight * 0.65;
    const cropX = (video.videoWidth - cropW) / 2;
    const cropY = (video.videoHeight - cropH) / 2;

    ctx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
    const { data } = ctx.getImageData(0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
    const sample = sampleFrameFromRgba(data, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
    lastSampleRef.current = sample;
    return sample;
  }, []);

  const captureCurrentFrame = useCallback(
    (source: 'auto' | 'manual', currentSample?: ReturnType<typeof sampleFrameFromRgba> | null) => {
      const video = videoRef.current;
      if (
        encodingRef.current ||
        !video ||
        video.readyState < 2 ||
        video.videoWidth === 0 ||
        video.videoHeight === 0
      ) {
        return;
      }

      encodingRef.current = true;
      const sampleForState = currentSample ?? lastSampleRef.current ?? sampleCurrentFrame();
      if (source === 'manual' && sampleForState) {
        autoStateRef.current = markManualCapture(autoStateRef.current, sampleForState, Date.now());
        setHint('captured');
        setProgress(0);
      }

      const srcW = video.videoWidth;
      const srcH = video.videoHeight;
      const scale = Math.min(1, MAX_CAPTURE_DIMENSION / Math.max(srcW, srcH));
      const targetW = Math.max(1, Math.round(srcW * scale));
      const targetH = Math.max(1, Math.round(srcH * scale));

      let canvas = captureCanvasRef.current;
      if (!canvas) {
        canvas = document.createElement('canvas');
        captureCanvasRef.current = canvas;
      }
      canvas.width = targetW;
      canvas.height = targetH;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        encodingRef.current = false;
        return;
      }

      ctx.drawImage(video, 0, 0, targetW, targetH);
      triggerCaptureFeedback();

      canvas.toBlob(
        (blob) => {
          encodingRef.current = false;
          if (!blob) return;
          const file = new File([blob], `voucher-${Date.now()}.jpg`, {
            type: 'image/jpeg',
          });
          onCaptureFileRef.current(file);
        },
        'image/jpeg',
        JPEG_QUALITY,
      );
    },
    [sampleCurrentFrame, triggerCaptureFeedback],
  );

  // Initialize rear camera stream and clean up tracks/timers on unmount.
  useEffect(() => {
    if (!supportsLiveVoucherCamera()) {
      return () => {
        if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
        if (badgeTimerRef.current !== null) window.clearTimeout(badgeTimerRef.current);
      };
    }

    let cancelled = false;

    navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) {
          setCameraStatus('unavailable');
          return;
        }
        video.srcObject = stream;
        video
          .play()
          .then(() => {
            if (!cancelled) setCameraStatus('ready');
          })
          .catch(() => {
            if (!cancelled) setCameraStatus('ready');
          });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const name = error instanceof DOMException ? error.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraStatus('denied');
        } else {
          setCameraStatus('unavailable');
        }
      });

    return () => {
      cancelled = true;
      stopStream();
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = null;
      }
      if (badgeTimerRef.current !== null) {
        window.clearTimeout(badgeTimerRef.current);
        badgeTimerRef.current = null;
      }
    };
  }, [stopStream]);

  // Auto-capture stability loop.
  useEffect(() => {
    if (cameraStatus !== 'ready' || !autoMode) return;

    const timer = window.setInterval(() => {
      const sample = sampleCurrentFrame();
      if (!sample) return;

      const step = stepAutoCapture(autoStateRef.current, sample, Date.now());
      autoStateRef.current = step.nextState;
      setProgress(step.progress);
      setHint(step.hint);

      if (step.shouldCapture) {
        captureCurrentFrame('auto', sample);
      }
    }, ANALYSIS_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [autoMode, cameraStatus, captureCurrentFrame, sampleCurrentFrame]);

  const handleToggleAutoMode = useCallback(() => {
    setAutoMode((prev) => {
      const next = !prev;
      if (next) {
        autoStateRef.current = createInitialAutoCaptureState();
        setProgress(0);
        setHint('focus_receipt');
      }
      return next;
    });
  }, []);

  const handleViewfinderTap = useCallback(() => {
    if (!autoMode && cameraStatus === 'ready') {
      captureCurrentFrame('manual');
    }
  }, [autoMode, cameraStatus, captureCurrentFrame]);

  const isHighlighted = hint === 'steady' || hint === 'captured' || showCapturedBadge;
  const cornerColorClass = isHighlighted ? 'border-emerald-400' : 'border-white/85';

  const instructionText = !autoMode
    ? 'Toca el botón para capturar'
    : hint === 'captured' || showCapturedBadge
      ? '¡Escaneado! Pon el siguiente voucher'
      : hint === 'swap_voucher'
        ? 'Cambia al siguiente voucher'
        : hint === 'steady'
          ? 'Mantén firme…'
          : 'Enfoca el voucher dentro del marco';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white"
      role="dialog"
      aria-modal="true"
      aria-label={`Escáner de vouchers: ${runTitle}`}
    >
      {/* Live rear camera feed */}
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        className="absolute inset-0 size-full object-cover"
      />

      {/* Subtle dark vignette for HUD legibility */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/75 via-slate-950/10 to-slate-950/85"
      />

      {/* White screen flash on capture */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-30 bg-white transition-opacity duration-200 ${
          flashing ? 'opacity-90' : 'opacity-0'
        }`}
      />

      {/* Top HUD bar */}
      <header
        className="relative z-20 flex items-center justify-between gap-2 px-3 pb-2"
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-slate-900/75 px-3 text-sm font-semibold text-white ring-1 ring-white/20 backdrop-blur-md transition active:scale-95"
            aria-label="Cerrar escáner"
          >
            <X className="size-4" />
            <span>Listo</span>
          </button>
          <span className="hidden truncate text-xs font-medium text-white/80 sm:inline">
            {runTitle}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-action-primary/90 px-2.5 text-xs font-semibold text-action-foreground tabular-nums backdrop-blur-md">
            <CheckCircle2 className="size-3.5 shrink-0" />
            <span>{confirmedTotal} listos</span>
          </span>

          {queueSummary.pending > 0 ? (
            <span className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-slate-900/80 px-2.5 text-xs font-semibold text-white ring-1 ring-white/20 tabular-nums backdrop-blur-md">
              <Loader2 className="size-3.5 shrink-0 animate-spin text-emerald-300" />
              <span>En cola: {queueSummary.pending}</span>
            </span>
          ) : null}

          {queueSummary.needsReview > 0 ? (
            <button
              type="button"
              onClick={onOpenReview}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-full bg-amber-400 px-3 text-xs font-bold text-amber-950 shadow-soft tabular-nums transition active:scale-95"
            >
              <TriangleAlert className="size-3.5 shrink-0" />
              <span>Revisar ({queueSummary.needsReview})</span>
            </button>
          ) : null}
        </div>
      </header>

      {/* Center area: viewfinder or camera error fallback */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-5">
        {cameraStatus === 'denied' || cameraStatus === 'unavailable' ? (
          <div className="w-full max-w-sm rounded-panel bg-slate-900/90 p-6 text-center ring-1 ring-white/15 backdrop-blur-md">
            <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-slate-800 text-amber-300">
              <CameraOff className="size-6" />
            </div>
            <h2 className="text-base font-bold text-white">
              {cameraStatus === 'denied'
                ? 'Permiso de cámara denegado'
                : 'Cámara en vivo no disponible'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-white/80">
              {cameraStatus === 'denied'
                ? 'Activa el acceso a la cámara en los ajustes del navegador o sube tus vouchers desde la galería.'
                : 'Este navegador no pudo abrir la cámara trasera en vivo. Puedes elegir las fotos directamente desde tu galería.'}
            </p>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onOpenGallery}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-action-primary px-4 text-sm font-semibold text-action-foreground transition hover:bg-action-primary-hover active:scale-[0.99]"
              >
                <ImagePlus className="size-4" />
                <span>Elegir fotos de galería</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-slate-800 px-4 text-sm font-semibold text-white ring-1 ring-white/15 transition hover:bg-slate-700 active:scale-[0.99]"
              >
                Volver
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Capture confirmation toast badge */}
            <div
              className={`mb-3 min-h-[34px] transition-all duration-200 ${
                showCapturedBadge
                  ? 'translate-y-0 opacity-100'
                  : 'pointer-events-none -translate-y-1 opacity-0'
              }`}
              aria-live="polite"
            >
              <span className="inline-flex items-center gap-1.5 rounded-full bg-action-primary px-3.5 py-1.5 text-xs font-bold text-action-foreground shadow-card">
                <CheckCircle2 className="size-3.5 shrink-0" />
                <span>¡Capturado! Cambia al siguiente voucher</span>
              </span>
            </div>

            {/* Receipt guide frame */}
            <div
              role={!autoMode ? 'button' : undefined}
              tabIndex={!autoMode ? 0 : undefined}
              aria-label={!autoMode ? 'Tocar para capturar voucher' : undefined}
              onClick={handleViewfinderTap}
              onKeyDown={(e) => {
                if (!autoMode && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  handleViewfinderTap();
                }
              }}
              className={`relative aspect-[3/4] max-h-[58vh] w-[min(82vw,340px)] overflow-hidden rounded-2xl border transition-colors duration-200 ${
                isHighlighted
                  ? 'border-emerald-400/80 shadow-[0_0_0_1px_rgba(52,211,153,0.45)]'
                  : 'border-white/30'
              } ${!autoMode ? 'cursor-pointer' : ''}`}
            >
              {/* Corner brackets */}
              <span
                aria-hidden="true"
                className={`absolute left-0 top-0 size-8 rounded-tl-2xl border-l-4 border-t-4 transition-colors duration-200 ${cornerColorClass}`}
              />
              <span
                aria-hidden="true"
                className={`absolute right-0 top-0 size-8 rounded-tr-2xl border-r-4 border-t-4 transition-colors duration-200 ${cornerColorClass}`}
              />
              <span
                aria-hidden="true"
                className={`absolute bottom-0 left-0 size-8 rounded-bl-2xl border-b-4 border-l-4 transition-colors duration-200 ${cornerColorClass}`}
              />
              <span
                aria-hidden="true"
                className={`absolute bottom-0 right-0 size-8 rounded-br-2xl border-b-4 border-r-4 transition-colors duration-200 ${cornerColorClass}`}
              />

              {/* Starting camera loader */}
              {cameraStatus === 'starting' ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/60 backdrop-blur-sm">
                  <Loader2 className="size-6 animate-spin text-emerald-300" />
                  <span className="text-xs font-medium text-white/90">Abriendo cámara…</span>
                </div>
              ) : null}

              {/* Auto-capture stability progress bar */}
              {autoMode && progress > 0 ? (
                <div className="absolute inset-x-3 bottom-3 h-1.5 overflow-hidden rounded-full bg-white/25">
                  <div
                    className="h-full rounded-full bg-action-primary transition-[width] duration-150 ease-out"
                    style={{ width: `${Math.min(100, Math.max(0, Math.round(progress * 100)))}%` }}
                  />
                </div>
              ) : null}
            </div>

            {/* Guidance pill */}
            <div className="mt-4 flex flex-col items-center gap-2">
              <p
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold backdrop-blur-md transition-colors ${
                  isHighlighted
                    ? 'bg-action-primary/90 text-action-foreground'
                    : 'bg-slate-900/75 text-white ring-1 ring-white/15'
                }`}
                aria-live="polite"
              >
                <span>{instructionText}</span>
              </p>

              {lastToastText ? (
                <p className="inline-flex max-w-[90vw] items-center gap-1.5 truncate rounded-full bg-slate-900/80 px-3 py-1 text-xs font-medium text-emerald-200 ring-1 ring-emerald-400/30 tabular-nums backdrop-blur-md">
                  <CheckCircle2 className="size-3.5 shrink-0 text-emerald-400" />
                  <span className="truncate">{lastToastText}</span>
                </p>
              ) : null}
            </div>
          </>
        )}
      </div>

      {/* Bottom control bar */}
      <footer
        className="relative z-20 flex items-center justify-between gap-3 px-5 pt-3"
        style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
      >
        {/* Left: Gallery picker */}
        <button
          type="button"
          onClick={onOpenGallery}
          className="inline-flex min-h-[48px] min-w-[48px] flex-col items-center justify-center gap-1 rounded-2xl bg-slate-900/75 px-3 py-2 text-[11px] font-semibold text-white ring-1 ring-white/20 backdrop-blur-md transition active:scale-95"
          aria-label="Elegir fotos de galería"
        >
          <ImagePlus className="size-5" />
          <span>Galería</span>
        </button>

        {/* Center: Tactile shutter button */}
        <button
          type="button"
          disabled={cameraStatus !== 'ready'}
          onClick={() => captureCurrentFrame('manual')}
          aria-label="Capturar voucher ahora"
          className="group relative flex size-[72px] shrink-0 items-center justify-center rounded-full border-4 border-white bg-white/15 p-1 transition active:scale-95 disabled:opacity-40"
        >
          <span
            aria-hidden="true"
            className="size-full rounded-full bg-white transition group-active:bg-action-primary"
          />
        </button>

        {/* Right: Auto/Manual toggle + Sound toggle */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleAutoMode}
            aria-pressed={autoMode}
            aria-label={autoMode ? 'Cambiar a captura manual' : 'Cambiar a captura automática'}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-xs font-bold ring-1 backdrop-blur-md transition active:scale-95 ${
              autoMode
                ? 'bg-action-primary/90 text-action-foreground ring-emerald-300/60'
                : 'bg-slate-900/75 text-white ring-white/20'
            }`}
          >
            {autoMode ? <Zap className="size-4" /> : <Hand className="size-4" />}
            <span>{autoMode ? 'Auto' : 'Manual'}</span>
          </button>

          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? 'Silenciar sonido de captura' : 'Activar sonido de captura'}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-slate-900/75 text-white ring-1 ring-white/20 backdrop-blur-md transition active:scale-95"
          >
            {soundEnabled ? <Volume2 className="size-5" /> : <VolumeX className="size-5 text-white/60" />}
          </button>
        </div>
      </footer>
    </div>
  );
}
