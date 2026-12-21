"use client";

import { useEffect, useRef, useState } from "react";
import type { Html5Qrcode } from "html5-qrcode";

const READER_ID = "scanner-reader";
/** El mismo QR no se vuelve a leer hasta que salga de la vista este tiempo */
const SAME_CODE_GAP_MS = 1500;

interface QrCameraProps {
  /** false mientras se muestra un resultado: la cámara sigue, pero no lee */
  active: boolean;
  onCode: (text: string) => void;
}

function cameraErrorMessage(err: unknown): string {
  const text = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  if (/NotAllowed|Permission/i.test(text)) {
    return "Permiso de cámara denegado. Actívalo en la configuración del navegador y toca Reintentar.";
  }
  if (/NotFound|DevicesNotFound/i.test(text)) return "No se encontró una cámara en este dispositivo.";
  if (/NotReadable|TrackStart/i.test(text)) return "Otra aplicación está usando la cámara. Ciérrala y toca Reintentar.";
  return "No se pudo abrir la cámara.";
}

/** Pista de video en uso (para linterna y enfoque) */
function currentTrack(): MediaStreamTrack | null {
  const video = document.querySelector<HTMLVideoElement>(`#${READER_ID} video`);
  const stream = video?.srcObject;
  return stream instanceof MediaStream ? stream.getVideoTracks()[0] || null : null;
}

// `torch` y `focusMode` existen en Chrome para Android, pero no en los tipos de TypeScript
type CameraExtras = { torch?: boolean; focusMode?: string };
const applyExtras = (track: MediaStreamTrack, extras: CameraExtras) =>
  track.applyConstraints({ advanced: [extras as MediaTrackConstraintSet] });

export function QrCamera({ active, onCode }: QrCameraProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const onCodeRef = useRef(onCode);
  const lockedRef = useRef(!active);
  const lastCodeRef = useRef({ text: "", seenAt: 0 });
  // Encadena arranques y paradas: la librería falla si se pisan
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  const [status, setStatus] = useState<"starting" | "ready" | "error">("starting");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [visible, setVisible] = useState(true);
  const [frameSize, setFrameSize] = useState(240);
  const [hasTorch, setHasTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  useEffect(() => {
    onCodeRef.current = onCode;
  }, [onCode]);

  useEffect(() => {
    lockedRef.current = !active;
  }, [active]);

  // Al salir de la app el teléfono corta la cámara: se apaga y se reabre al volver
  useEffect(() => {
    const onVisibility = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let scanner: Html5Qrcode | null = null;

    const onDecoded = (decoded: string) => {
      const text = decoded.trim();
      const now = Date.now();
      const last = lastCodeRef.current;
      const stillInView = last.text === text && now - last.seenAt < SAME_CODE_GAP_MS;
      if (stillInView) last.seenAt = now;
      // El bloqueo es inmediato: la cámara lee varias veces por segundo
      if (cancelled || lockedRef.current || stillInView) return;
      lockedRef.current = true;
      lastCodeRef.current = { text, seenAt: now };
      onCodeRef.current(text);
    };

    const start = async () => {
      if (cancelled) return;
      setStatus("starting");
      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
        if (cancelled || !boxRef.current) return;
        const instance = new Html5Qrcode(READER_ID, {
          verbose: false,
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
          useBarCodeDetectorIfSupported: true,
        });
        await instance.start(
          { facingMode: "environment" },
          {
            fps: 15,
            disableFlip: true,
            videoConstraints: {
              facingMode: "environment",
              width: { ideal: 1280 },
              height: { ideal: 960 },
            },
            // 75 % de lo que se ve; el marco dibujado usa la misma medida
            qrbox: (width, height) => {
              const visibleHeight = Math.min(height, boxRef.current?.clientHeight || height);
              const size = Math.max(120, Math.floor(Math.min(width, visibleHeight) * 0.75));
              setFrameSize(size);
              return { width: size, height: size };
            },
          },
          onDecoded,
          undefined
        );
        scanner = instance;
        if (cancelled) return;
        setStatus("ready");

        const track = currentTrack();
        const capabilities = (track?.getCapabilities?.() || {}) as {
          torch?: boolean;
          focusMode?: string[];
        };
        setTorchOn(false);
        setHasTorch(!!capabilities.torch);
        if (track && capabilities.focusMode?.includes("continuous")) {
          applyExtras(track, { focusMode: "continuous" }).catch(() => {});
        }
      } catch (err) {
        if (cancelled) return;
        setError(cameraErrorMessage(err));
        setStatus("error");
      }
    };

    const stop = async () => {
      if (!scanner) return;
      try {
        await scanner.stop();
        scanner.clear();
      } catch {
        // Ya estaba detenida
      }
    };

    queueRef.current = queueRef.current.then(start);
    return () => {
      cancelled = true;
      queueRef.current = queueRef.current.then(stop);
    };
  }, [visible, attempt]);

  // Pantalla encendida mientras se escanea
  useEffect(() => {
    if (!visible || !("wakeLock" in navigator)) return;
    let released = false;
    let lock: WakeLockSentinel | null = null;
    navigator.wakeLock
      .request("screen")
      .then((sentinel) => {
        if (released) sentinel.release().catch(() => {});
        else lock = sentinel;
      })
      .catch(() => {});
    return () => {
      released = true;
      lock?.release().catch(() => {});
    };
  }, [visible]);

  async function toggleTorch() {
    const track = currentTrack();
    if (!track) return;
    try {
      await applyExtras(track, { torch: !torchOn });
      setTorchOn(!torchOn);
    } catch {
      setHasTorch(false);
    }
  }

  return (
    <div ref={boxRef} className="absolute inset-0 overflow-hidden">
      {/* La librería escribe aquí el video; se centra para que coincida con el marco */}
      <div className="absolute inset-0 flex items-center justify-center">
        <div id={READER_ID} className="w-full shrink-0 [&_#qr-shaded-region>div]:hidden" />
      </div>

      {status === "ready" && active && (
        <>
          <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
            <div className="relative" style={{ width: frameSize, height: frameSize }}>
              <span className="absolute top-0 left-0 w-10 h-10 border-t-4 border-l-4 border-sky rounded-tl-2xl" />
              <span className="absolute top-0 right-0 w-10 h-10 border-t-4 border-r-4 border-sky rounded-tr-2xl" />
              <span className="absolute bottom-0 left-0 w-10 h-10 border-b-4 border-l-4 border-sky rounded-bl-2xl" />
              <span className="absolute bottom-0 right-0 w-10 h-10 border-b-4 border-r-4 border-sky rounded-br-2xl" />
            </div>
          </div>
          <p className="absolute bottom-3 inset-x-0 z-10 text-center text-white text-sm font-medium pointer-events-none [text-shadow:0_1px_4px_rgba(0,0,0,.8)]">
            Apunta al código QR
          </p>
        </>
      )}

      {hasTorch && status === "ready" && (
        <button
          type="button"
          onClick={toggleTorch}
          aria-pressed={torchOn}
          aria-label={torchOn ? "Apagar linterna" : "Encender linterna"}
          className={`absolute top-3 right-3 z-10 w-12 h-12 rounded-full flex items-center justify-center ${
            torchOn ? "bg-gold text-ink" : "bg-black/50 text-white"
          }`}
        >
          <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
            <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z" />
          </svg>
        </button>
      )}

      {status === "starting" && (
        <p className="absolute inset-0 z-10 flex items-center justify-center text-slate-300 text-sm">
          Abriendo la cámara…
        </p>
      )}

      {status === "error" && (
        <div className="absolute inset-0 z-10 bg-slate-900 flex flex-col items-center justify-center text-center px-8">
          <p className="text-white text-base font-semibold">Cámara no disponible</p>
          <p className="text-slate-300 text-sm mt-1.5">{error}</p>
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="mt-5 min-h-12 px-6 rounded-xl bg-white text-ink text-sm font-semibold"
          >
            Reintentar
          </button>
        </div>
      )}
    </div>
  );
}
