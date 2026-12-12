"use client";
// Exercise without the watch: describe it in words, the AI estimates calories for your weight, you review and save.
import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Actions, Sheet, inputClass, inputStyle } from "@/components/finance/Sheet";
import { useBackClose } from "@/lib/useBackClose";
import { useTheme } from "@/lib/theme";
import { Estimate, extraApi } from "@/lib/extra";

export default function ExtraActivitySheet({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  useBackClose(onClose);
  const { accents } = useTheme();
  const [text, setText] = useState("");
  const [est, setEst] = useState<Estimate | null>(null);
  const [kcal, setKcal] = useState("");
  const [busy, setBusy] = useState(false);

  async function calculate() {
    setBusy(true);
    try { const e = await extraApi.estimate(text); setEst(e); setKcal(String(e.kcal)); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!est) return;
    const k = Number(kcal.replace(",", "."));
    setBusy(true);
    try {
      await extraApi.save(est.items.map(i => i.name).join(" + ").slice(0, 90), k, est.minutes, est.items);
      toast.success(`Apuntado: ${Math.round(k)} kcal`); onSaved(); onClose();
    } catch (e) { toast.error((e as Error).message); setBusy(false); }
  }

  return (
    <Sheet title="Ejercicio sin reloj" onClose={onClose}>
      <p className="text-xs" style={{ color: "var(--text-muted)" }}>Cuéntalo como lo dirías: «10 minutos de saco de boxeo, 3 series de 10 flexiones y curl de bíceps». Calculo las calorías con tu peso.</p>
      <textarea value={text} onChange={e => { setText(e.target.value); setEst(null); }} rows={3} placeholder="Lo que has hecho…" className={inputClass} style={inputStyle} />
      {!est && (
        <button onClick={calculate} disabled={busy || text.trim().length < 3} className="w-full py-3 rounded-xl text-sm font-black flex items-center justify-center gap-2 disabled:opacity-50"
          style={{ background: `linear-gradient(135deg,${accents.main},${accents.light})`, color: "#fff" }}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />} Calcular las calorías
        </button>
      )}
      {est && (
        <>
          <div className="rounded-xl p-3 space-y-1.5" style={{ background: "var(--surface-2)" }}>
            {est.items.map((i, k) => (
              <div key={k} className="flex justify-between text-sm" style={{ color: "var(--text-primary)" }}>
                <span>{i.name} <span style={{ color: "var(--text-muted)" }}>· {i.minutes} min</span></span><b>{i.kcal} kcal</b>
              </div>
            ))}
            {est.notes && <p className="text-[11px] pt-1" style={{ color: "var(--text-muted)" }}>{est.notes}{est.weight_kg ? ` (peso: ${est.weight_kg} kg)` : ""}</p>}
          </div>
          <label className="block text-xs space-y-1" style={{ color: "var(--text-muted)" }}><span>Total de calorías (puedes corregirlo)</span>
            <input value={kcal} onChange={e => setKcal(e.target.value)} inputMode="decimal" className={inputClass + " text-lg font-black"} style={inputStyle} />
          </label>
          <Actions onCancel={onClose} onSave={save} saving={busy} disabled={!Number(kcal.replace(",", "."))} saveLabel="Apuntar" />
        </>
      )}
    </Sheet>
  );
}
