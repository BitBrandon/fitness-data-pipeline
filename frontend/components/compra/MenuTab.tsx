"use client";
// Weekly menu: an AI plans lunch and dinner for the next 7 days from what is at home;
// the ingredients minus the pantry become the shopping list.
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ListPlus, Loader2, RefreshCw, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Actions, Sheet } from "@/components/finance/Sheet";
import { useSettings } from "@/lib/settings";
import { useTheme } from "@/lib/theme";
import { PlanSlot, ShoppingLine, pantryApi, qty } from "@/lib/pantry";
import { localDate } from "@/lib/nutrition";

const card = { background: "var(--surface)", border: "1px solid var(--border-col)" };
const DAYS = 7;

const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return localDate(d); };

export default function MenuTab({ onListChanged }: { onListChanged: () => void }) {
  const { accents } = useTheme();
  const { settings } = useSettings();
  const start = useMemo(() => localDate(), []);
  const [plan, setPlan] = useState<PlanSlot[] | null>(null);
  const [people, setPeople] = useState(1);
  // which meals to plan (kept on this device); the default is breakfast + dinner
  const [meals, setMeals] = useState<string[]>(() => {
    try { const m = JSON.parse(localStorage.getItem("menu_meals") ?? "null"); if (Array.isArray(m) && m.length) return m; } catch { /* default */ }
    return ["desayuno", "cena"];
  });
  const toggleMeal = (m: string) => setMeals(cur => {
    const next = cur.includes(m) ? cur.filter(x => x !== m) : [...cur, m];
    if (!next.length) return cur;
    localStorage.setItem("menu_meals", JSON.stringify(next));
    return next;
  });
  const [busy, setBusy] = useState<string | null>(null);   // "all" or "date/meal"
  const [open, setOpen] = useState<string | null>(null);
  const [lines, setLines] = useState<ShoppingLine[] | null>(null);

  const load = useCallback(() => pantryApi.plan(start, DAYS).then(r => setPlan(r.plan)).catch(() => setPlan([])), [start]);
  useEffect(() => { load(); }, [load]);

  async function generate() {
    setBusy("all");
    try { await pantryApi.generatePlan(start, people, settings.kcalIntakeGoal, DAYS, meals); await load(); toast.success("Menú de la semana listo"); }
    catch (e) { toast.error((e as Error).message || "No se pudo planificar"); }
    finally { setBusy(null); }
  }
  async function swap(s: PlanSlot) {
    setBusy(`${s.date}/${s.meal}`);
    try { await pantryApi.regenerateSlot(s.date, s.meal, people, settings.kcalIntakeGoal); await load(); }
    catch (e) { toast.error((e as Error).message || "No se pudo cambiar"); }
    finally { setBusy(null); }
  }
  async function remove(s: PlanSlot) {
    setPlan(p => p && p.filter(x => !(x.date === s.date && x.meal === s.meal)));
    try { await pantryApi.deleteSlot(s.date, s.meal); } catch { toast.error("No se pudo quitar"); load(); }
  }
  async function openShopping() {
    setBusy("shop");
    try { setLines((await pantryApi.planShopping(start, DAYS)).lines); }
    catch { toast.error("No se pudo preparar la lista"); }
    finally { setBusy(null); }
  }

  const dates = Array.from({ length: DAYS }, (_, i) => addDays(start, i));
  const byDate = (d: string) => (plan ?? []).filter(s => s.date === d);
  const empty = plan !== null && plan.length === 0;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl p-4 space-y-3" style={card}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-black" style={{ color: "var(--text-primary)" }}>Menú de los próximos 7 días</p>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>Con lo que ya tienes en casa.</p>
          </div>
          <div className="flex rounded-full p-0.5 shrink-0" style={{ background: "var(--surface-2)" }} role="group" aria-label="Personas">
            {[1, 2].map(n => (
              <button key={n} onClick={() => setPeople(n)} className="text-xs font-bold px-3 py-1.5 rounded-full"
                style={people === n ? { background: accents.main, color: "#fff" } : { color: "var(--text-muted)" }}>{n} {n === 1 ? "persona" : "personas"}</button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Comidas a planificar">
          <span className="text-xs mr-1" style={{ color: "var(--text-muted)" }}>Planificar:</span>
          {(["desayuno", "comida", "cena"] as const).map(m => (
            <button key={m} onClick={() => toggleMeal(m)} className="text-xs font-bold px-3 py-1.5 rounded-full capitalize"
              style={meals.includes(m) ? { background: accents.main, color: "#fff" } : { background: "var(--surface-2)", color: "var(--text-muted)" }}>{m}</button>
          ))}
        </div>
        <button onClick={generate} disabled={busy !== null} className="w-full py-3 rounded-xl text-sm font-black flex items-center justify-center gap-2 disabled:opacity-60"
          style={{ background: `linear-gradient(135deg,${accents.main},${accents.light})`, color: "#fff" }}>
          {busy === "all" ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
          {busy === "all" ? "Pensando el menú… (puede tardar medio minuto)" : empty || plan === null ? "Planificar la semana" : "Volver a planificar la semana"}
        </button>
        {!empty && plan !== null && (
          <button onClick={openShopping} disabled={busy !== null} className="w-full py-3 rounded-xl text-sm font-black flex items-center justify-center gap-2 disabled:opacity-60"
            style={{ background: "var(--c-hl)", color: "#1a1200" }}>
            {busy === "shop" ? <Loader2 size={16} className="animate-spin" /> : <ListPlus size={16} />} Generar la lista de la compra
          </button>
        )}
      </div>

      {empty && busy !== "all" && (
        <p className="text-sm text-center py-6" style={{ color: "var(--text-muted)" }}>
          Aún no hay menú. Pulsa «Planificar la semana» y te propongo qué comer cada día; luego sacas la lista de la compra con un toque.
        </p>
      )}

      {dates.map(d => {
        const slots = byDate(d);
        if (!slots.length) return null;
        return (
          <section key={d} className="rounded-2xl overflow-hidden" style={card}>
            <p className="px-4 pt-3 pb-1 text-xs font-bold uppercase tracking-[0.12em]" style={{ color: d === start ? accents.hl : "var(--text-muted)" }}>
              {d === start ? "Hoy · " : ""}{new Date(`${d}T12:00:00`).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "short" })}
            </p>
            {slots.map(s => {
              const key = `${s.date}/${s.meal}`;
              return (
                <div key={key} className="px-4 py-2.5" style={{ borderTop: "1px solid var(--border-col)" }}>
                  <div className="flex items-start gap-2">
                    <button onClick={() => setOpen(open === key ? null : key)} className="flex-1 min-w-0 text-left">
                      <p className="text-[11px] font-bold uppercase tracking-[0.1em]" style={{ color: "var(--text-muted)" }}>{s.meal === "desayuno" ? "Desayuno" : s.meal === "comida" ? "Comida" : "Cena"}</p>
                      <p className="text-sm font-semibold flex items-center gap-1" style={{ color: "var(--text-primary)" }}>
                        {s.dish}<ChevronDown size={14} style={{ color: "var(--text-muted)", transform: open === key ? "rotate(180deg)" : undefined }} />
                      </p>
                      <p className="text-xs" style={{ color: "var(--text-muted)" }}><b style={{ color: accents.hl }}>{s.kcal} kcal</b> · P {Math.round(s.protein_g)} g</p>
                    </button>
                    <button onClick={() => swap(s)} disabled={busy !== null} aria-label="Otra idea" title="Otra idea" className="w-9 h-9 rounded-full flex items-center justify-center disabled:opacity-40"
                      style={{ background: "var(--surface-2)", color: "var(--text-muted)" }}>
                      {busy === key ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
                    </button>
                    <button onClick={() => remove(s)} aria-label="Quitar" title="Quitar" className="w-9 h-9 rounded-full flex items-center justify-center"
                      style={{ background: "var(--surface-2)", color: "var(--text-muted)" }}><X size={15} /></button>
                  </div>
                  {open === key && (
                    <p className="text-xs mt-2 leading-relaxed" style={{ color: "var(--text-muted)" }}>
                      {s.ingredients.map(i => `${i.name} ${qty(i.quantity, i.unit)}${i.unit === "ud" ? "" : ""}`).join(" · ")}
                    </p>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}

      {lines && <ShoppingSheet lines={lines} onClose={() => setLines(null)} onDone={() => { setLines(null); onListChanged(); }} />}
    </div>
  );
}

/** The ingredients of the menu minus what is at home: tick what to put on the list. */
function ShoppingSheet({ lines, onClose, onDone }: { lines: ShoppingLine[]; onClose: () => void; onDone: () => void }) {
  const [on, setOn] = useState<boolean[]>(() => lines.map(l => l.checked));
  const [saving, setSaving] = useState(false);
  const chosen = lines.filter((_, i) => on[i]);

  async function save() {
    setSaving(true);
    try {
      const r = await pantryApi.applyPlanShopping(chosen.map(l => ({ name: l.name, unit: l.unit, category: l.category, item_id: l.item_id, to_buy: l.to_buy })));
      toast.success(`${r.added.length} producto(s) a la lista de la compra`);
      onDone();
    } catch { toast.error("No se pudo añadir a la lista"); setSaving(false); }
  }

  return (
    <Sheet title="Lista para el menú" onClose={onClose}>
      <p className="text-xs" style={{ color: "var(--text-muted)" }}>Lo que necesitan los platos menos lo que ya tienes. Marca lo que quieres comprar.</p>
      {lines.length === 0 && <p className="text-sm" style={{ color: "var(--text-muted)" }}>No hace falta comprar nada.</p>}
      <div className="space-y-1.5">
        {lines.map((l, i) => (
          <label key={`${l.name}-${l.unit}`} className="flex items-start gap-3 rounded-xl p-2.5" style={{ background: "var(--surface-2)", opacity: l.status === "suficiente" ? 0.55 : 1 }}>
            <input type="checkbox" checked={on[i]} onChange={e => setOn(o => o.map((v, k) => (k === i ? e.target.checked : v)))} className="w-4 h-4 mt-1 shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                {l.name} <span style={{ color: "var(--text-muted)" }}>· {l.status === "revisar" ? `necesitas ${qty(l.needed, l.unit)}` : `comprar ${qty(l.to_buy, l.unit)}`}</span>
              </span>
              <span className="block text-xs" style={{ color: "var(--text-muted)" }}>
                {l.item_id == null ? "No lo tienes" : l.status === "suficiente" ? `Ya tienes suficiente (${qty(l.have, l.have_unit ?? l.unit)})`
                  : l.status === "revisar" ? `Tienes ${qty(l.have, l.have_unit ?? "ud")}: no puedo compararlo con ${l.unit}, revísalo`
                  : `Necesitas ${qty(l.needed, l.unit)}, tienes ${qty(l.have, l.unit)}`}
                {l.on_list ? " · ya está en la lista" : ""}
              </span>
            </span>
          </label>
        ))}
      </div>
      <Actions onCancel={onClose} onSave={save} saving={saving} disabled={chosen.length === 0} saveLabel={`Añadir ${chosen.length} a la lista`} />
    </Sheet>
  );
}
