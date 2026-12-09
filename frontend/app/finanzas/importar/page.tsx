"use client";
// Bank statement import: upload → check the columns → import (duplicates are skipped).
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { inputStyle } from "@/components/finance/Sheet";
import { useTheme } from "@/lib/theme";
import { ValidationError } from "@/lib/training";
import { ImportPreview, Setup, euros, financeApi } from "@/lib/finance";

type Key = keyof ImportPreview["mapping"];
const FIELDS: { key: Key; label: string }[] = [
  { key: "date", label: "Fecha" }, { key: "concept", label: "Concepto" }, { key: "amount", label: "Importe (con signo)" },
  { key: "amount_out", label: "…o columna de cargos" }, { key: "amount_in", label: "…y columna de abonos" },
];
const card = { background: "var(--surface)", border: "1px solid var(--border-col)" };

/** Same rules as the server, only for the preview column. */
function amountOf(text: string) {
  let s = (text ?? "").replace(/\s|€/g, "");
  if (!s) return null;
  if (s.includes(",") && s.includes(".")) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (s.includes(",")) s = s.replace(",", ".");
  else if (/^[-+]?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export default function ImportarPage() {
  const router = useRouter();
  const { accents } = useTheme();
  const fileRef = useRef<HTMLInputElement>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [accountId, setAccountId] = useState("");
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [mapping, setMapping] = useState<ImportPreview["mapping"] | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ imported: number; duplicates: number; invalid: number; categorized: number } | null>(null);

  useEffect(() => {
    financeApi.setup().then(s => { setSetup(s); setAccountId(s.accounts.find(a => !a.archived)?.account_id ?? ""); })
      .catch(() => toast.error("No se pudo cargar"));
  }, []);

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true); setResult(null); setFileName(file.name);
    try {
      const p = await financeApi.importPreview(file);
      setPreview(p); setMapping(p.mapping);
    } catch (e) {
      toast.error(e instanceof ValidationError ? e.message : "No se pudo leer el archivo");
    } finally { setBusy(false); }
  }

  const sample = useMemo(() => preview?.rows.slice(0, 8) ?? [], [preview]);

  async function commit() {
    if (!preview || !mapping) return;
    setBusy(true);
    try {
      const r = await financeApi.importCommit(accountId, mapping, preview.rows);
      setResult(r);
      toast.success(`${r.imported} movimientos importados`);
    } catch (e) {
      toast.error(e instanceof ValidationError ? e.message : "No se pudo importar");
    } finally { setBusy(false); }
  }

  const ready = mapping && mapping.date != null && mapping.concept != null &&
    (mapping.amount != null || mapping.amount_out != null || mapping.amount_in != null) && accountId;

  return (
    <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
      <div>
        <p className="text-[9px] tracking-[0.3em] font-semibold uppercase" style={{ color: accents.hl }}>Finanzas</p>
        <h1 className="text-xl font-black" style={{ color: "var(--text-primary)" }}>Importar extracto</h1>
        <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
          Descarga los movimientos desde la web o la app de tu banco (Excel .xlsx o CSV) y súbelos aquí. Si un movimiento ya
          estaba importado, no se repite.
        </p>
      </div>

      {setup && !setup.accounts.length && (
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>Primero crea la cuenta en <Link href="/finanzas/cuentas" className="underline">Cuentas</Link>.</p>
      )}

      {/* 1. file + account */}
      <div className="rounded-2xl p-4 space-y-3" style={card}>
        <input ref={fileRef} type="file" accept=".csv,.xlsx,.xlsm,.txt" className="hidden" onChange={e => upload(e.target.files?.[0])} />
        <button onClick={() => fileRef.current?.click()} disabled={busy}
          className="w-full py-6 rounded-2xl flex flex-col items-center gap-2 disabled:opacity-60"
          style={{ background: "var(--surface-2)", border: `1px dashed ${accents.hl}66`, color: accents.hl }}>
          {busy && !preview ? <Loader2 className="animate-spin" size={26} /> : fileName ? <FileSpreadsheet size={26} /> : <Upload size={26} />}
          <span className="text-sm font-bold">{fileName || "Elegir archivo del banco"}</span>
          {preview && <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>{preview.total_rows} filas encontradas · toca para cambiarlo</span>}
        </button>
        {setup && setup.accounts.length > 0 && (
          <label className="block text-xs space-y-1" style={{ color: "var(--text-muted)" }}>
            <span>¿De qué cuenta es este extracto?</span>
            <select value={accountId} onChange={e => setAccountId(e.target.value)} className="w-full rounded-xl px-3 py-2.5 text-base outline-none" style={inputStyle}>
              {setup.accounts.filter(a => !a.archived).map(a => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}
            </select>
          </label>
        )}
      </div>

      {/* 2. columns */}
      {preview && mapping && !result && (
        <div className="rounded-2xl p-4 space-y-3" style={card}>
          <p className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>Revisa las columnas</p>
          <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            Lo he adivinado por los títulos. Si el banco separa cargos y abonos en dos columnas, deja «Importe» vacío y elige esas dos.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {FIELDS.map(f => (
              <label key={f.key} className="block text-xs space-y-1" style={{ color: "var(--text-muted)" }}>
                <span>{f.label}</span>
                <select value={mapping[f.key] ?? ""} className="w-full rounded-xl px-2 py-2 text-sm outline-none" style={inputStyle}
                  onChange={e => setMapping({ ...mapping, [f.key]: e.target.value === "" ? null : Number(e.target.value) })}>
                  <option value="">—</option>
                  {preview.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
                </select>
              </label>
            ))}
          </div>

          {/* preview of what will be imported */}
          <div className="overflow-x-auto rounded-xl" style={{ border: "1px solid var(--border-col)" }}>
            <table className="w-full text-xs">
              <thead><tr style={{ background: "var(--surface-2)", color: "var(--text-muted)" }}>
                <th className="text-left px-2 py-1.5">Fecha</th><th className="text-left px-2 py-1.5">Concepto</th><th className="text-right px-2 py-1.5">Importe</th>
              </tr></thead>
              <tbody>
                {sample.map((r, i) => {
                  const amount = mapping.amount != null ? amountOf(r[mapping.amount])
                    : ((amountOf(r[mapping.amount_in ?? -1] ?? "") ?? 0) - Math.abs(amountOf(r[mapping.amount_out ?? -1] ?? "") ?? 0)) || null;
                  return (
                    <tr key={i} style={{ borderTop: "1px solid var(--border-col)", color: "var(--text-primary)" }}>
                      <td className="px-2 py-1.5 whitespace-nowrap">{mapping.date != null ? r[mapping.date] : "—"}</td>
                      <td className="px-2 py-1.5 truncate max-w-48">{mapping.concept != null ? r[mapping.concept] : "—"}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums" style={{ color: amount != null && amount > 0 ? "#00C950" : undefined }}>
                        {amount != null ? euros(amount) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <button onClick={commit} disabled={!ready || busy} className="w-full py-3.5 rounded-2xl text-sm font-black flex items-center justify-center gap-2 disabled:opacity-50"
            style={{ background: accents.main, color: "#fff" }}>
            {busy ? <><Loader2 size={16} className="animate-spin" /> Importando…</> : `Importar ${preview.rows.length} filas`}
          </button>
        </div>
      )}

      {/* 3. result */}
      {result && (
        <div className="rounded-2xl p-5 space-y-3 text-center" style={card}>
          <CheckCircle2 className="mx-auto" size={36} style={{ color: "#00C950" }} />
          <p className="text-lg font-black" style={{ color: "var(--text-primary)" }}>{result.imported} movimientos importados</p>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            {result.categorized} ya con categoría · {result.duplicates} ya estaban y se han saltado
            {result.invalid > 0 && ` · ${result.invalid} filas sin fecha, concepto o importe`}
          </p>
          <div className="flex gap-2">
            <button onClick={() => { setPreview(null); setMapping(null); setResult(null); setFileName(""); }}
              className="flex-1 py-3 rounded-xl text-sm font-bold" style={inputStyle}>Importar otro</button>
            <button onClick={() => router.push("/finanzas/movimientos")} className="flex-1 py-3 rounded-xl text-sm font-black"
              style={{ background: accents.main, color: "#fff" }}>Ver movimientos</button>
          </div>
        </div>
      )}
    </main>
  );
}
