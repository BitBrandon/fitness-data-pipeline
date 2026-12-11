"use client";
// Barcode scan. Over https (Tailscale HTTPS) it opens the live camera and reads the code by itself;
// over plain http the browser forbids the camera, so it falls back to the phone's own camera app
// taking a photo that we read here.
import { useEffect, useRef, useState } from "react";
import { Loader2, ScanBarcode, X } from "lucide-react";
import { toast } from "sonner";
import { useBackClose } from "@/lib/useBackClose";

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];

/** Full-screen camera that stops at the first barcode it sees. */
function LiveScanner({ onCode, onClose, onFail }: { onCode: (code: string) => void; onClose: () => void; onFail: () => void }) {
  useBackClose(onClose);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cb = useRef({ onCode, onClose, onFail });
  cb.current = { onCode, onClose, onFail };

  useEffect(() => {
    let stream: MediaStream | null = null, stopped = false, timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()); };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
        });
      } catch { if (!stopped) cb.current.onFail(); return; }
      if (stopped) { stop(); return; }
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play().catch(() => {});
      // continuous autofocus where the phone allows it
      try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }); } catch { /* not supported */ }

      const found = (code: string) => {
        if (stopped || !/^\d{8,14}$/.test(code)) return false;
        navigator.vibrate?.(60);
        stop();
        cb.current.onCode(code);
        return true;
      };

      // the browser's own detector (Chrome on Android) is the fastest; zxing otherwise
      const Native = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
      if (Native) {
        const detector = new Native({ formats: FORMATS });
        const tick = async () => {
          if (stopped) return;
          try { const r = await detector.detect(video); if (r[0] && found(r[0].rawValue)) return; } catch { /* frame not ready */ }
          timer = setTimeout(tick, 120);
        };
        tick();
      } else {
        const z = await import("@zxing/library");
        const reader = new z.MultiFormatReader();
        reader.setHints(new Map<number, unknown>([
          [z.DecodeHintType.POSSIBLE_FORMATS, [z.BarcodeFormat.EAN_13, z.BarcodeFormat.EAN_8, z.BarcodeFormat.UPC_A, z.BarcodeFormat.UPC_E]],
          [z.DecodeHintType.TRY_HARDER, true],
        ]));
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
        const tick = () => {
          if (stopped) return;
          if (video.videoWidth) {
            canvas.width = video.videoWidth; canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0);
            try {
              const r = reader.decode(new z.BinaryBitmap(new z.HybridBinarizer(new z.HTMLCanvasElementLuminanceSource(canvas))));
              if (found(r.getText())) return;
            } catch { /* nothing readable in this frame */ }
          }
          timer = setTimeout(tick, 150);
        };
        tick();
      }
    })();
    return stop;
  }, []);

  return (
    <div className="fixed inset-0 z-[60] bg-black flex flex-col">
      <video ref={videoRef} playsInline muted className="absolute inset-0 w-full h-full object-cover" />
      <div className="relative flex items-center justify-between p-4" style={{ background: "linear-gradient(rgba(0,0,0,0.7), transparent)" }}>
        <p className="text-sm font-bold text-white">Apunta al código de barras</p>
        <button onClick={onClose} aria-label="Cerrar" className="w-10 h-10 rounded-full flex items-center justify-center text-white" style={{ background: "rgba(255,255,255,0.2)" }}><X size={20} /></button>
      </div>
      <div className="relative flex-1 flex items-center justify-center pointer-events-none">
        <div className="w-[80%] max-w-sm h-36 rounded-2xl" style={{ border: "3px solid var(--c-hl)", boxShadow: "0 0 0 100vmax rgba(0,0,0,0.45)" }} />
      </div>
      <p className="relative text-center text-xs text-white/80 pb-10">Se lee solo, sin hacer foto</p>
    </div>
  );
}

/** Reads an EAN/UPC barcode from a photo. Tries two sizes (and zxing also tries it rotated). */
export async function readBarcode(file: File): Promise<string | null> {
  const { BarcodeFormat, BinaryBitmap, DecodeHintType, HTMLCanvasElementLuminanceSource, HybridBinarizer, MultiFormatReader } =
    await import("@zxing/library");
  const bitmap = await createImageBitmap(file);
  const reader = new MultiFormatReader();
  reader.setHints(new Map<number, unknown>([
    [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]],
    [DecodeHintType.TRY_HARDER, true],
  ]));
  for (const maxSide of [1600, 900]) {
    const ratio = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * ratio);
    canvas.height = Math.round(bitmap.height * ratio);
    canvas.getContext("2d", { willReadFrequently: true })!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    try {
      const result = reader.decode(new BinaryBitmap(new HybridBinarizer(new HTMLCanvasElementLuminanceSource(canvas))));
      return result.getText();
    } catch { /* not found at this size: try the next */ }
  }
  return null;
}

export default function ScanButton({ onCode, className, style, label }: {
  onCode: (code: string) => void; className?: string; style?: React.CSSProperties; label?: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);
  const canLive = typeof window !== "undefined" && window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const code = await readBarcode(file);
      if (code) onCode(code);
      else toast.error("No he podido leer el código", { description: "Acércate, que salga entero y bien enfocado, o escríbelo a mano." });
    } catch {
      toast.error("No se pudo procesar la foto");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";  // lets you take the same photo again
    }
  }

  return (
    <>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => onFile(e.target.files?.[0])} />
      {live && <LiveScanner onClose={() => setLive(false)}
        onCode={code => { setLive(false); onCode(code); }}
        onFail={() => { setLive(false); toast.error("No he podido abrir la cámara", { description: "Revisa el permiso de cámara del navegador. Te abro la cámara normal." }); fileRef.current?.click(); }} />}
      <button type="button" onClick={() => (canLive ? setLive(true) : fileRef.current?.click())} disabled={busy} className={className} style={style}
        aria-label="Escanear código de barras" title="Escanear código de barras">
        {busy ? <Loader2 size={18} className="animate-spin" /> : <ScanBarcode size={18} />}
        {label}
      </button>
    </>
  );
}
