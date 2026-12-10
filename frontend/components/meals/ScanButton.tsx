"use client";
// Barcode scan: the phone's own camera takes a photo of the code and we read it here.
// (Live camera preview needs https; this works over plain http, Tailscale or the home WiFi.)
import { useRef, useState } from "react";
import { Loader2, ScanBarcode } from "lucide-react";
import { toast } from "sonner";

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
      <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className={className} style={style}
        aria-label="Escanear código de barras" title="Escanear código de barras">
        {busy ? <Loader2 size={18} className="animate-spin" /> : <ScanBarcode size={18} />}
        {label}
      </button>
    </>
  );
}
