"use client";
// Add food to a meal: search a product (Open Food Facts), analyse a photo (Claude) or type it in.
import { useBackClose } from "@/lib/useBackClose";
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Camera, Lightbulb, Loader2, Minus, PencilLine, Plus, Search, Sparkles, Star, Trash2, Warehouse, X } from "lucide-react";
import { toast } from "sonner";
import { useTheme } from "@/lib/theme";
import { newId, ValidationError } from "@/lib/training";
import {
  EntryPayload, GeneratedIdea, IdeaFood, Meal, MEAL_LABEL, MyFood, PhotoItem, Product, RecentFood, nutritionApi, scale, shrinkPhoto,
} from "@/lib/nutrition";
import { PantryItem, pantryApi, qty } from "@/lib/pantry";
import { useSettings } from "@/lib/settings";
import ScanButton from "./ScanButton";

type Tab = "buscar" | "ideas" | "mios" | "despensa" | "foto" | "manual";
const MEALS: Meal[] = ["desayuno", "comida", "merienda", "cena", "picoteo"];

const num = (s: string) => { const n = Number(s.replace(",", ".")); return s.trim() && Number.isFinite(n) && n >= 0 ? n : null; };

export default function AddFoodSheet({ date, initialMeal, photoEnabled, onClose, onSaved }: {
  date: string; initialMeal: Meal; photoEnabled: boolean; onClose: () => void; onSaved: () => void;
}) {
  useBackClose(onClose);
  const { accents } = useTheme();
  const [meal, setMeal] = useState<Meal>(initialMeal);
  const [tab, setTab] = useState<Tab>("buscar");
  const [saving, setSaving] = useState(false);

  async function save(entries: EntryPayload[]) {
    setSaving(true);
    try {
      for (const e of entries) await nutritionApi.saveEntry(newId("f_"), e);
      toast.success(entries.length === 1 ? `${entries[0].name} añadido` : `${entries.length} alimentos añadidos`);
      onSaved(); onClose();
    } catch (e) {
      toast.error(e instanceof ValidationError ? e.message : "No se pudo guardar", { description: "¿Hay conexión?" });
      setSaving(false);
    }
  }

  const base = { date, meal };
  const inputStyle = { background: "var(--surface-2)", color: "var(--text-primary)", border: "1px solid var(--border-col)" };

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center" style={{ background: "rgba(0,0,0,0.6)" }} onClick={onClose}>
      <motion.div className="w-full md:max-w-lg max-h-[92vh] flex flex-col rounded-t-3xl md:rounded-3xl overflow-hidden"
        style={{ background: "var(--surface)", border: "1px solid var(--border-col)" }}
        initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.25 }}
        onClick={e => e.stopPropagation()}>

        <div className="px-4 pt-4 pb-3 space-y-3" style={{ borderBottom: "1px solid var(--border-col)" }}>
          <div className="flex items-center justify-between">
            <h2 className="text-base font-black" style={{ color: "var(--text-primary)" }}>Añadir comida</h2>
            <button onClick={onClose} aria-label="Cerrar" style={{ color: "var(--text-muted)" }}><X size={20} /></button>
          </div>
          <div className="flex gap-1.5 overflow-x-auto">
            {MEALS.map(m => (
              <button key={m} onClick={() => setMeal(m)} className="text-xs px-3 py-1.5 rounded-full whitespace-nowrap"
                style={meal === m ? { background: accents.main, color: "#fff" } : { background: "var(--surface-2)", color: "var(--text-muted)" }}>
                {MEAL_LABEL[m]}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-6 gap-1 p-1 rounded-xl" style={{ background: "var(--surface-2)" }}>
            {([["buscar", "Buscar", Search], ["ideas", "Ideas", Lightbulb], ["mios", "Míos", Star], ["despensa", "Casa", Warehouse], ["foto", "Foto", Camera], ["manual", "A mano", PencilLine]] as const).map(([k, label, Icon]) => (
              <button key={k} onClick={() => setTab(k)} className="py-1.5 rounded-lg text-[11px] font-bold flex flex-col items-center gap-0.5"
                style={tab === k ? { background: "var(--surface)", color: "var(--text-primary)" } : { color: "var(--text-muted)" }}>
                <Icon size={15} /> {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-y-auto flex-1">
          {tab === "buscar" && <SearchTab inputStyle={inputStyle} saving={saving}
            onAdd={(p, grams, count) => save([{
              ...base, name: (p.brand ? `${p.name} (${p.brand})` : p.name) + (count ? ` × ${count}` : ""),
              grams, ...scale(p, grams), source: p.generic ? "manual" : "off", code: p.code,
            }])} />}
          {tab === "ideas" && <IdeasTab meal={meal} saving={saving}
            onAdd={i => save([{ ...base, name: i.name, grams: i.grams, kcal: i.kcal, protein_g: i.protein_g, carbs_g: i.carbs_g, fat_g: i.fat_g, source: "manual" }])} />}
          {tab === "mios" && <MineTab date={date} meal={meal} inputStyle={inputStyle} onDone={() => { onSaved(); onClose(); }} />}
          {tab === "despensa" && <PantryTab date={date} meal={meal} onDone={() => { onSaved(); onClose(); }} />}
          {tab === "foto" && <PhotoTab enabled={photoEnabled} inputStyle={inputStyle} saving={saving}
            onAdd={items => save(items.map(i => ({ ...base, name: i.name, grams: i.grams, kcal: i.kcal, protein_g: i.protein_g, carbs_g: i.carbs_g, fat_g: i.fat_g, source: "ia" as const })))} />}
          {tab === "manual" && <ManualTab inputStyle={inputStyle} saving={saving}
            onAdd={async (e, saveAsMine) => {
              if (saveAsMine) {
                try { await nutritionApi.saveMyFood(newId("mf_"), { ...e, code: null }); toast.success(`«${e.name}» guardado en Míos`); }
                catch { toast.error("No se pudo guardar en Míos"); }
              }
              await save([{ ...base, ...e, source: "manual" }]);
            }} />}
        </div>
      </motion.div>
    </div>
  );
}

// ── Ideas: what to eat — from what is at home, popular dishes, and your favourites ──
function IdeasTab({ meal, saving, onAdd }: {
  meal: Meal; saving: boolean;
  onAdd: (i: { name: string; grams: number; kcal: number; protein_g: number; carbs_g: number; fat_g: number }) => void;
}) {
  const { accents } = useTheme();
  const { settings } = useSettings();
  const [data, setData] = useState<{ popular: IdeaFood[]; favorites: MyFood[] } | null>(null);
  const [generated, setGenerated] = useState<GeneratedIdea[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [cat, setCat] = useState("Todo");

  useEffect(() => { nutritionApi.ideas().then(setData).catch(() => setData({ popular: [], favorites: [] })); }, []);

  async function generate() {
    setLoading(true); setError("");
    try { setGenerated((await nutritionApi.generateIdeas(meal, settings.kcalIntakeGoal)).ideas); }
    catch (e) { setError((e as Error).message || "No he podido pensar ideas ahora mismo."); }
    finally { setLoading(false); }
  }

  const Row = ({ name, sub, kcal, protein, onClick }: { name: string; sub?: string; kcal: number; protein: number; onClick: () => void }) => (
    <div className="flex items-center gap-3 py-2.5" style={{ borderTop: "1px solid var(--border-col)" }}>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{name}</p>
        {sub && <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>{sub}</p>}
        <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}><b style={{ color: accents.hl }}>{Math.round(kcal)} kcal</b> · P {Math.round(protein)} g</p>
      </div>
      <button onClick={onClick} disabled={saving} aria-label={`Añadir ${name}`} className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 disabled:opacity-50"
        style={{ background: accents.main, color: "#fff" }}><Plus size={18} /></button>
    </div>
  );

  const cats = ["Todo", ...Array.from(new Set((data?.popular ?? []).map(p => p.category)))];
  const popular = (data?.popular ?? []).filter(p => cat === "Todo" || p.category === cat);

  return (
    <div className="p-4 space-y-5">
      <section className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-[0.12em]" style={{ color: "var(--text-muted)" }}>Con lo que tienes en casa</p>
        <button onClick={generate} disabled={loading} className="w-full py-3 rounded-xl text-sm font-black flex items-center justify-center gap-2 disabled:opacity-60"
          style={{ background: "var(--surface-2)", color: "var(--text-primary)" }}>
          {loading ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} style={{ color: accents.hl }} />}
          {generated ? "Dame otras ideas" : `Sugerir ideas para ${MEAL_LABEL[meal].toLowerCase()}`}
        </button>
        {error && <p className="text-xs" style={{ color: "#FF3B30" }}>{error}</p>}
        {generated?.map((g, i) => (
          <Row key={i} name={g.name} sub={g.why} kcal={g.kcal} protein={g.protein_g} onClick={() => onAdd(g)} />
        ))}
        {generated && <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>Ideas de una IA gratuita con valores aproximados: ajústalos si hace falta.</p>}
      </section>

      {(data?.favorites.length ?? 0) > 0 && (
        <section className="space-y-0">
          <p className="text-xs font-bold uppercase tracking-[0.12em] mb-1" style={{ color: "var(--text-muted)" }}>Tus favoritos</p>
          {data!.favorites.map(f => <Row key={f.food_id} name={f.name} kcal={f.kcal} protein={f.protein_g ?? 0}
            onClick={() => onAdd({ name: f.name, grams: f.grams ?? 0, kcal: f.kcal, protein_g: f.protein_g ?? 0, carbs_g: f.carbs_g ?? 0, fat_g: f.fat_g ?? 0 })} />)}
        </section>
      )}

      <section className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-[0.12em]" style={{ color: "var(--text-muted)" }}>Populares</p>
        <div className="flex gap-1.5 overflow-x-auto">
          {cats.map(c => (
            <button key={c} onClick={() => setCat(c)} className="text-xs px-3 py-1.5 rounded-full whitespace-nowrap"
              style={cat === c ? { background: accents.main, color: "#fff" } : { background: "var(--surface-2)", color: "var(--text-muted)" }}>{c}</button>
          ))}
        </div>
        <div>{popular.map(p => <Row key={p.name} name={p.name} sub={`${p.grams} g`} kcal={p.kcal} protein={p.protein_g} onClick={() => onAdd(p)} />)}</div>
        <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>Valores medios aproximados.</p>
      </section>
    </div>
  );
}

// ── Search: common foods (huevo frito...) first, then Open Food Facts products ─
const fmtCount = (n: number) => String(n).replace(".", ",");

function SearchTab({ inputStyle, saving, onAdd }: {
  inputStyle: React.CSSProperties; saving: boolean; onAdd: (p: Product, grams: number, count?: string) => void;
}) {
  const { accents } = useTheme();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Product[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<Product | null>(null);
  const [grams, setGrams] = useState("100");
  const [byUnit, setByUnit] = useState(false);  // count units (2 huevos) instead of grams
  const [count, setCount] = useState(1);
  const seq = useRef(0);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults(null); return; }
    const mine = ++seq.current;
    const t = setTimeout(async () => {
      setLoading(true); setError("");
      try {
        // A barcode typed in goes straight to that product
        const r = /^\d{8,14}$/.test(term) ? [await nutritionApi.barcode(term)] : await nutritionApi.searchFoods(term);
        if (mine === seq.current) setResults(r);
      } catch (e) {
        if (mine === seq.current) { setResults([]); setError((e as Error).message); }
      } finally {
        if (mine === seq.current) setLoading(false);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [q]);

  if (picked) {
    const unit = picked.unit ?? null;
    const g = byUnit && unit ? Math.round(count * unit.grams * 10) / 10 : num(grams) ?? 0;
    const m = scale(picked, g);
    return (
      <div className="p-4 space-y-4">
        <div>
          <p className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>{picked.name}</p>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            {picked.generic ? "Valores medios aproximados · " : picked.brand && `${picked.brand} · `}
            {picked.kcal_100g} kcal / 100 g{unit && ` · 1 ${unit.label} ≈ ${unit.grams} g`}
            {picked.serving_size && ` · ración: ${picked.serving_size}`}
          </p>
        </div>
        {unit && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl" style={{ background: "var(--surface-2)" }}>
            {([[true, `Por ${unit.plural.split(" ")[0]}`], [false, "En gramos"]] as const).map(([mode, label]) => (
              <button key={label} onClick={() => setByUnit(mode)} className="py-2 rounded-lg text-sm font-bold"
                style={byUnit === mode ? { background: "var(--surface)", color: "var(--text-primary)" } : { color: "var(--text-muted)" }}>
                {label}
              </button>
            ))}
          </div>
        )}
        {unit && byUnit ? (
          <div className="flex items-center justify-center gap-4">
            <button onClick={() => setCount(c => Math.max(0.5, c - 0.5))} className="w-12 h-12 rounded-xl flex items-center justify-center"
              style={{ background: "var(--surface-2)", color: "var(--text-primary)" }} aria-label="Menos"><Minus size={20} /></button>
            <div className="w-36 text-center">
              <p className="text-4xl font-black tabular-nums" style={{ color: "var(--text-primary)" }}>{fmtCount(count)}</p>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>{count === 1 ? unit.label : unit.plural} · {Math.round(g)} g</p>
            </div>
            <button onClick={() => setCount(c => c + (c < 2 ? 0.5 : 1))} className="w-12 h-12 rounded-xl flex items-center justify-center"
              style={{ background: "var(--surface-2)", color: "var(--text-primary)" }} aria-label="Más"><Plus size={20} /></button>
          </div>
        ) : (
          <label className="block text-xs" style={{ color: "var(--text-muted)" }}>¿Cuántos gramos?
            <input autoFocus value={grams} onChange={e => setGrams(e.target.value)} inputMode="decimal"
              className="w-full mt-1 rounded-xl px-3 py-3 text-lg font-black outline-none" style={inputStyle} />
          </label>
        )}
        <div className="grid grid-cols-4 gap-2 text-center">
          {[["kcal", m.kcal], ["Prot.", m.protein_g], ["Hidr.", m.carbs_g], ["Grasa", m.fat_g]].map(([l, v]) => (
            <div key={l as string} className="rounded-xl py-2" style={{ background: "var(--surface-2)" }}>
              <p className="text-base font-black" style={{ color: l === "kcal" ? accents.hl : "var(--text-primary)" }}>{v ?? "—"}</p>
              <p className="text-[10px] uppercase" style={{ color: "var(--text-muted)" }}>{l}</p>
            </div>
          ))}
        </div>
        <div className="flex gap-2">
          <button onClick={() => setPicked(null)} className="flex-1 py-3 rounded-xl text-sm font-bold" style={inputStyle}>Volver</button>
          <button onClick={() => onAdd(picked, g, unit && byUnit ? fmtCount(count) : undefined)} disabled={!g || saving}
            className="flex-1 py-3 rounded-xl text-sm font-black disabled:opacity-50" style={{ background: accents.main, color: "#fff" }}>
            {saving ? "Guardando…" : "Añadir"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-3">
      <div className="flex gap-2">
        <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Huevo frito, arroz, yogur, código de barras…"
          className="flex-1 min-w-0 rounded-xl px-3 py-2.5 text-base outline-none" style={inputStyle} />
        <ScanButton onCode={setQ} className="px-3 rounded-xl flex items-center justify-center" style={{ background: accents.main, color: "#fff" }} />
      </div>
      {loading && <p className="text-xs flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}><Loader2 size={13} className="animate-spin" /> Buscando…</p>}
      {error && <p className="text-xs" style={{ color: accents.hl2 }}>{error}</p>}
      {results?.length === 0 && !loading && !error && (
        <p className="text-sm text-center py-4" style={{ color: "var(--text-muted)" }}>Nada encontrado. Prueba con otras palabras o añádelo a mano.</p>
      )}
      {results?.map((p, i) => (
        <button key={`${p.code ?? p.name}-${i}`} onClick={() => { setPicked(p); setGrams("100"); setCount(1); setByUnit(!!p.unit); }}
          className="w-full text-left flex items-center gap-3 py-2 row-hover rounded-lg px-1">
          {p.image_url
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={p.image_url} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" />
            : <div className="w-10 h-10 rounded-lg shrink-0 flex items-center justify-center text-[9px] font-black uppercase"
                style={{ background: "var(--surface-2)", color: p.generic ? accents.hl : "var(--text-muted)" }}>{p.generic ? "Común" : ""}</div>}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate" style={{ color: "var(--text-primary)" }}>{p.name}</p>
            <p className="text-[11px] truncate" style={{ color: "var(--text-muted)" }}>
              {p.generic ? (p.unit ? `1 ${p.unit.label} ≈ ${p.unit.grams} g` : "Por 100 g") : p.brand ?? "Sin marca"}
            </p>
          </div>
          <span className="text-xs font-bold shrink-0" style={{ color: accents.hl }}>{Math.round(p.kcal_100g)} kcal/100 g</span>
        </button>
      ))}
      <p className="text-[10px] text-center pt-2" style={{ color: "var(--text-muted)" }}>«Común»: valores medios aproximados · el resto, productos de Open Food Facts</p>
    </div>
  );
}

// ── Photo (Claude or Groq) ────────────────────────────────────────────────────────────
type EditableItem = PhotoItem & { key: string; keep: boolean; base: PhotoItem };

function PhotoTab({ enabled, inputStyle, saving, onAdd }: {
  enabled: boolean; inputStyle: React.CSSProperties; saving: boolean; onAdd: (items: PhotoItem[]) => void;
}) {
  const { accents } = useTheme();
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [hint, setHint] = useState("");
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<EditableItem[] | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  if (!enabled) {
    return (
      <div className="p-6 text-center space-y-2">
        <Sparkles className="mx-auto" size={28} style={{ color: accents.hl }} />
        <p className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>Análisis de fotos con IA</p>
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          Haces una foto del plato y la IA estima los alimentos, los gramos y las calorías. Se activa al poner la
          clave de Claude (ANTHROPIC_API_KEY) o de Groq (GROQ_API_KEY) en el .env del servidor.
        </p>
      </div>
    );
  }

  function pick(f: File | undefined) {
    if (!f) return;
    setFile(f); setItems(null); setError("");
    setPreview(URL.createObjectURL(f));
  }

  async function analyze() {
    if (!file) return;
    setLoading(true); setError("");
    try {
      const r = await nutritionApi.analyzePhoto(await shrinkPhoto(file), hint);
      setItems(r.items.map(i => ({ ...i, key: newId(), keep: true, base: i })));
      setNotes(r.notes);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const change = (key: string, patch: Partial<EditableItem>) =>
    setItems(list => list && list.map(i => (i.key === key ? { ...i, ...patch } : i)));

  /** Changing the grams rescales calories and macros from the AI's estimate. */
  function changeGrams(i: EditableItem, grams: number) {
    const f = i.base.grams > 0 ? grams / i.base.grams : 0;
    const r = (v: number) => Math.round(v * f * 10) / 10;
    change(i.key, { grams, kcal: Math.round(i.base.kcal * f), protein_g: r(i.base.protein_g), carbs_g: r(i.base.carbs_g), fat_g: r(i.base.fat_g) });
  }
  const kept = items?.filter(i => i.keep && i.name.trim()) ?? [];

  return (
    <div className="p-4 space-y-3">
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden"
        onChange={e => pick(e.target.files?.[0])} />
      {preview ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt="Tu comida" onClick={() => fileRef.current?.click()}
          className="w-full max-h-56 object-cover rounded-2xl cursor-pointer" />
      ) : (
        <button onClick={() => fileRef.current?.click()} className="w-full py-10 rounded-2xl flex flex-col items-center gap-2"
          style={{ background: "var(--surface-2)", border: `1px dashed ${accents.hl}66`, color: accents.hl }}>
          <Camera size={30} /> <span className="text-sm font-bold">Hacer o elegir foto</span>
        </button>
      )}

      {file && !items && (
        <>
          <input value={hint} onChange={e => setHint(e.target.value)} placeholder="Detalle opcional (p. ej. «el arroz lleva chorizo»)"
            className="w-full rounded-xl px-3 py-2.5 text-sm outline-none" style={inputStyle} />
          <button onClick={analyze} disabled={loading} className="w-full py-3 rounded-xl text-sm font-black flex items-center justify-center gap-2 disabled:opacity-60"
            style={{ background: accents.main, color: "#fff" }}>
            {loading ? <><Loader2 size={16} className="animate-spin" /> Analizando… (unos segundos)</> : <><Sparkles size={16} /> Analizar con IA</>}
          </button>
        </>
      )}
      {error && <p className="text-sm" style={{ color: accents.hl2 }}>{error}</p>}

      {items && (
        <>
          {notes && <p className="text-xs italic" style={{ color: "var(--text-muted)" }}>{notes}</p>}
          {items.length === 0 && <p className="text-sm" style={{ color: "var(--text-muted)" }}>No se ha reconocido comida en la foto.</p>}
          {items.map(i => (
            <div key={i.key} className="rounded-xl p-2.5 space-y-2" style={{ background: "var(--surface-2)", opacity: i.keep ? 1 : 0.45 }}>
              <div className="flex items-center gap-2">
                <input type="checkbox" checked={i.keep} onChange={e => change(i.key, { keep: e.target.checked })} className="w-4 h-4 accent-current" />
                <input value={i.name} onChange={e => change(i.key, { name: e.target.value })}
                  className="flex-1 min-w-0 bg-transparent text-sm font-semibold outline-none" style={{ color: "var(--text-primary)" }} />
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {(["grams", "kcal", "protein_g", "carbs_g", "fat_g"] as const).map(f => (
                  <label key={f} className="text-[9px] uppercase text-center" style={{ color: "var(--text-muted)" }}>
                    {{ grams: "g", kcal: "kcal", protein_g: "Prot.", carbs_g: "Hidr.", fat_g: "Grasa" }[f]}
                    <input value={String(i[f])} inputMode="decimal"
                      onChange={e => f === "grams"
                        ? changeGrams(i, num(e.target.value) ?? 0)
                        : change(i.key, { [f]: num(e.target.value) ?? 0 } as Partial<EditableItem>)}
                      className="w-full mt-0.5 rounded-lg py-1.5 text-center text-sm font-bold outline-none" style={inputStyle} />
                  </label>
                ))}
              </div>
            </div>
          ))}
          <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            Es una estimación: revisa los gramos antes de guardar (las calorías se ajustan solas).
          </p>
          <button onClick={() => onAdd(kept)} disabled={!kept.length || saving}
            className="w-full py-3 rounded-xl text-sm font-black disabled:opacity-50" style={{ background: accents.main, color: "#fff" }}>
            {saving ? "Guardando…" : `Añadir ${kept.length} alimento(s) · ${Math.round(kept.reduce((t, i) => t + i.kcal, 0))} kcal`}
          </button>
        </>
      )}
    </div>
  );
}

// ── Manual ────────────────────────────────────────────────────────────────────
function ManualTab({ inputStyle, saving, onAdd }: {
  inputStyle: React.CSSProperties; saving: boolean;
  onAdd: (e: { name: string; grams: number | null; kcal: number; protein_g: number | null; carbs_g: number | null; fat_g: number | null }, saveAsMine: boolean) => void;
}) {
  const { accents } = useTheme();
  const [f, setF] = useState({ name: "", grams: "", kcal: "", protein: "", carbs: "", fat: "" });
  const [mine, setMine] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF(v => ({ ...v, [k]: e.target.value }));
  const kcal = num(f.kcal);
  const box = (k: keyof typeof f, label: string, mode: "text" | "decimal" = "decimal") => (
    <label className="block text-xs" style={{ color: "var(--text-muted)" }}>{label}
      <input value={f[k]} onChange={set(k)} inputMode={mode}
        className="w-full mt-1 rounded-xl px-3 py-2.5 text-base outline-none" style={inputStyle} />
    </label>
  );
  return (
    <div className="p-4 space-y-3">
      {box("name", "Alimento", "text")}
      <div className="grid grid-cols-2 gap-2">{box("grams", "Gramos (opcional)")}{box("kcal", "Calorías")}</div>
      <div className="grid grid-cols-3 gap-2">{box("protein", "Proteína g")}{box("carbs", "Hidratos g")}{box("fat", "Grasa g")}</div>
      <label className="flex items-center gap-2 text-sm" style={{ color: "var(--text-primary)" }}>
        <input type="checkbox" checked={mine} onChange={e => setMine(e.target.checked)} /> Guardarlo en «Míos» para repetirlo con un toque
      </label>
      <button disabled={!f.name.trim() || kcal == null || saving}
        onClick={() => onAdd({ name: f.name.trim(), grams: num(f.grams), kcal: kcal!, protein_g: num(f.protein), carbs_g: num(f.carbs), fat_g: num(f.fat) }, mine)}
        className="w-full py-3 rounded-xl text-sm font-black disabled:opacity-50" style={{ background: accents.main, color: "#fff" }}>
        {saving ? "Guardando…" : "Añadir"}
      </button>
    </div>
  );
}

// ── From the pantry (Lista de la compra) ──────────────────────────────────────
function PantryTab({ date, meal, onDone }: { date: string; meal: Meal; onDone: () => void }) {
  const { accents } = useTheme();
  const inputStyle = { background: "var(--surface-2)", color: "var(--text-primary)", border: "1px solid var(--border-col)" };
  const [items, setItems] = useState<PantryItem[] | null>(null);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<PantryItem | null>(null);
  const [amount, setAmount] = useState(1);
  const [amountText, setAmountText] = useState("1");
  const [mode, setMode] = useState<"ud" | "g">("ud");   // by units or by weight
  const [gpuText, setGpuText] = useState("");
  const [deduct, setDeduct] = useState(true);
  const [kcal, setKcal] = useState("");
  const [saving, setSaving] = useState(false);
  const setAmt = (v: number) => { const r = Math.round(v * 100) / 100; setAmount(r); setAmountText(String(r).replace(".", ",")); };

  useEffect(() => {
    pantryApi.items().then(d => setItems(d.items.filter(i => i.quantity > 0))).catch(() => setItems([]));
  }, []);

  if (!items) return <p className="p-4 text-xs flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}><Loader2 size={13} className="animate-spin" /> Cargando la despensa…</p>;

  if (picked) {
    const weightUnit = picked.unit === "g" || picked.unit === "ml";
    const gMode = !weightUnit && mode === "g";          // typing grams of a packet / unit
    const gpu = picked.grams_per_unit;                   // grams in one unit
    const units = gMode ? (gpu ? amount / gpu : null) : amount;
    const step = gMode ? 10 : weightUnit ? 50 : 1;
    const maxNow = gMode ? picked.quantity * (gpu ?? 0) : picked.quantity;
    const total = picked.kcal_per_unit != null && units != null ? Math.round(picked.kcal_per_unit * units) : null;
    function switchMode(m: "ud" | "g") {
      setMode(m); localStorage.setItem(`mode:${picked!.item_id}`, m);
      setAmt(m === "g" ? 50 : 1);
    }
    async function saveGpu() {
      const g = num(gpuText); if (!g || !picked) return;
      const { item_id, checked, last_bought, low, days_left, ...rest } = picked; void checked; void last_bought; void low; void days_left;
      try {
        // per-unit calories were for the old unit size: rescale them to the new size
        const k = (v: number | null) => (v == null || !picked.grams_per_unit ? v : Math.round((v / picked.grams_per_unit) * g * 10) / 10);
        await pantryApi.save(item_id, { ...rest, grams_per_unit: g, kcal_per_unit: k(rest.kcal_per_unit), protein_per_unit: k(rest.protein_per_unit),
          carbs_per_unit: k(rest.carbs_per_unit), fat_per_unit: k(rest.fat_per_unit) });
        const d = await pantryApi.items();
        const fresh = d.items.find(x => x.item_id === item_id);
        setItems(d.items.filter(x => x.quantity > 0)); if (fresh) setPicked(fresh);
        setGpuText(""); toast.success(`Guardado: 1 ${picked.unit === "ud" ? "unidad" : picked.unit} = ${g} g`);
      } catch { toast.error("No se pudo guardar"); }
    }
    const manualKcal = num(kcal);
    async function consume() {
      if (!picked) return;
      setSaving(true);
      try {
        const r = await pantryApi.consume(picked.item_id, gMode ? 1 : amount, date, meal, total == null ? manualKcal ?? undefined : undefined, deduct, gMode ? amount : undefined);
        toast.success(`${picked.name} apuntado`, { description: deduct ? `Quedan ${qty(r.item.quantity, r.item.unit)} en casa${r.added_to_list ? " · añadido a la lista de la compra" : ""}` : "La despensa se queda como estaba" });
        onDone();
      } catch (e) {
        toast.error(e instanceof ValidationError ? e.message : "No se pudo apuntar");
        setSaving(false);
      }
    }
    return (
      <div className="p-4 space-y-4">
        <div>
          <p className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>{picked.name}</p>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>En casa: {qty(picked.quantity, picked.unit)}</p>
        </div>
        {!weightUnit && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl" style={{ background: "var(--surface-2)" }} role="group" aria-label="Medir en">
            {([["ud", picked.unit === "ud" ? "Unidades" : picked.unit.charAt(0).toUpperCase() + picked.unit.slice(1) + "s"], ["g", "Gramos"]] as const).map(([k, label]) => (
              <button key={k} onClick={() => switchMode(k)} className="py-1.5 rounded-lg text-xs font-bold"
                style={mode === k ? { background: "var(--surface)", color: "var(--text-primary)" } : { color: "var(--text-muted)" }}>{label}</button>
            ))}
          </div>
        )}
        {gMode && !gpu && (
          <div className="rounded-xl p-3 space-y-2" style={{ background: "var(--surface-2)" }}>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>¿Cuántos gramos tiene 1 {picked.unit === "ud" ? "unidad" : picked.unit} de este producto? (viene en el envase)</p>
            <div className="flex gap-2">
              <input value={gpuText} onChange={e => setGpuText(e.target.value)} inputMode="decimal" placeholder="500" className="flex-1 rounded-xl px-3 py-2 text-base outline-none" style={inputStyle} />
              <button onClick={saveGpu} disabled={!num(gpuText)} className="px-4 rounded-xl text-sm font-black disabled:opacity-50" style={{ background: accents.main, color: "#fff" }}>Guardar</button>
            </div>
          </div>
        )}
        {gMode && gpu != null && (
          <p className="text-center text-[11px]" style={{ color: "var(--text-muted)" }}>
            1 {picked.unit === "ud" ? "unidad" : picked.unit} = {gpu} g
            {gpu === 100 && " (¿es el peso real del envase? tócalo para corregirlo)"}
            {" · "}<button onClick={() => setGpuText(String(gpu))} className="underline">cambiar</button>
          </p>
        )}
        {gMode && gpu != null && gpuText && (
          <div className="flex gap-2">
            <input value={gpuText} onChange={e => setGpuText(e.target.value)} inputMode="decimal" className="flex-1 rounded-xl px-3 py-2 text-base outline-none" style={inputStyle} aria-label="Gramos por unidad" />
            <button onClick={saveGpu} disabled={!num(gpuText)} className="px-4 rounded-xl text-sm font-black disabled:opacity-50" style={{ background: accents.main, color: "#fff" }}>Guardar</button>
          </div>
        )}
        {gMode && (
          <div className="flex justify-center gap-1.5">
            {[25, 50, 100, 150].map(g => (
              <button key={g} onClick={() => setAmt(g)} className="text-xs font-bold px-3 py-1.5 rounded-full"
                style={amount === g ? { background: accents.main, color: "#fff" } : { background: "var(--surface-2)", color: "var(--text-muted)" }}>{g} g</button>
            ))}
          </div>
        )}
        <div className="flex items-center justify-center gap-4">
          <button onClick={() => setAmt(Math.max(deduct ? step : 0.05, amount - (deduct ? step : step === 1 ? 0.5 : step)))} className="w-11 h-11 rounded-xl flex items-center justify-center"
            style={{ background: "var(--surface-2)", color: "var(--text-primary)" }} aria-label="Menos"><Minus size={18} /></button>
          <input value={amountText} inputMode="decimal" aria-label="Cantidad"
            onChange={e => { setAmountText(e.target.value); const v = Number(e.target.value.replace(",", ".")); if (Number.isFinite(v) && v > 0) setAmount(v); }}
            className="text-3xl font-black tabular-nums w-28 text-center bg-transparent outline-none" style={{ color: "var(--text-primary)" }} />
          {gMode && <span className="text-xl font-black -ml-3" style={{ color: "var(--text-muted)" }}>g</span>}
          <button onClick={() => setAmt(deduct ? Math.min(maxNow, amount + step) : amount + (step === 1 ? 0.5 : step))} className="w-11 h-11 rounded-xl flex items-center justify-center"
            style={{ background: "var(--surface-2)", color: "var(--text-primary)" }} aria-label="Más"><Plus size={18} /></button>
        </div>
        <label className="flex items-center justify-center gap-2 text-xs" style={{ color: "var(--text-muted)" }}>
          <input type="checkbox" checked={deduct} onChange={e => { setDeduct(e.target.checked); localStorage.setItem(`deduct:${picked.item_id}`, e.target.checked ? "1" : "0"); }} className="w-4 h-4" />
          Quitarlo de la despensa
        </label>
        {total != null ? (
          <p className="text-center text-sm" style={{ color: "var(--text-muted)" }}><b style={{ color: accents.hl }}>{total} kcal</b>
            {picked.protein_per_unit != null && units != null && ` · P ${Math.round(picked.protein_per_unit * units)} g`}
            {gMode && units != null && ` · ${String(Math.round(units * 100) / 100).replace(".", ",")} ${picked.unit === "ud" ? "ud" : picked.unit}`}</p>
        ) : (
          <label className="block text-xs" style={{ color: "var(--text-muted)" }}>Este producto no tiene calorías guardadas. ¿Cuántas son?
            <input value={kcal} onChange={e => setKcal(e.target.value)} inputMode="decimal" placeholder="kcal"
              className="w-full mt-1 rounded-xl px-3 py-3 text-lg font-black outline-none" style={inputStyle} />
          </label>
        )}
        <div className="flex gap-2">
          <button onClick={() => setPicked(null)} className="flex-1 py-3 rounded-xl text-sm font-bold" style={inputStyle}>Volver</button>
          <button onClick={consume} disabled={saving || (gMode && !gpu) || (total == null && manualKcal == null && !(gMode && !gpu))}
            className="flex-1 py-3 rounded-xl text-sm font-black disabled:opacity-50" style={{ background: accents.main, color: "#fff" }}>
            {saving ? "Guardando…" : deduct ? "Apuntar y descontar" : "Apuntar"}
          </button>
        </div>
      </div>
    );
  }

  const shown = items.filter(i => !q.trim() || i.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="p-4 space-y-2">
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="¿Qué has cogido de casa?"
        className="w-full rounded-xl px-3 py-2.5 text-base outline-none" style={inputStyle} />
      {items.length === 0 && (
        <p className="text-sm text-center py-4" style={{ color: "var(--text-muted)" }}>
          La despensa está vacía. Se llena desde la Lista de la compra al terminar una compra.
        </p>
      )}
      {shown.map(i => (
        <button key={i.item_id} onClick={() => { const m = (localStorage.getItem(`mode:${i.item_id}`) as "ud" | "g" | null) ?? "ud"; setPicked(i); setMode(m); setGpuText(""); setAmt(i.unit === "g" || i.unit === "ml" ? Math.min(100, i.quantity) : m === "g" ? 50 : 1); setKcal(""); setDeduct(localStorage.getItem(`deduct:${i.item_id}`) !== "0"); }}
          className="w-full text-left flex items-center gap-3 py-2 px-1 rounded-lg row-hover">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate" style={{ color: "var(--text-primary)" }}>{i.name}</p>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>{qty(i.quantity, i.unit)} en casa</p>
          </div>
          <span className="text-xs font-bold shrink-0" style={{ color: i.kcal_per_unit != null ? accents.hl : "var(--text-muted)" }}>
            {i.kcal_per_unit != null ? `${Math.round(i.kcal_per_unit)} kcal/${i.unit === "ud" ? "ud" : i.unit}` : "sin kcal"}
          </span>
        </button>
      ))}
    </div>
  );
}

// ── Mine: saved dishes + what was eaten lately ────────────────────────────────
type Pick = { kind: "saved"; food: MyFood } | { kind: "recent"; food: RecentFood };

function MineTab({ date, meal, inputStyle, onDone }: { date: string; meal: Meal; inputStyle: React.CSSProperties; onDone: () => void }) {
  const { accents } = useTheme();
  const [saved, setSaved] = useState<MyFood[] | null>(null);
  const [recent, setRecent] = useState<RecentFood[] | null>(null);
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<Pick | null>(null);
  const [portions, setPortions] = useState(1);
  const [busy, setBusy] = useState(false);

  const load = () => {
    nutritionApi.myFoods().then(setSaved).catch(() => setSaved([]));
    nutritionApi.recent().then(setRecent).catch(() => setRecent([]));
  };
  useEffect(load, []);

  if (!saved || !recent) return <p className="p-4 text-xs flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}><Loader2 size={13} className="animate-spin" /> Cargando…</p>;

  async function star(r: RecentFood) {
    try {
      await nutritionApi.saveMyFood(newId("mf_"), { name: r.name, grams: r.grams, kcal: r.kcal, protein_g: r.protein_g, carbs_g: r.carbs_g, fat_g: r.fat_g, code: r.code });
      toast.success(`«${r.name}» guardado en Míos`);
      load();
    } catch { toast.error("No se pudo guardar"); }
  }

  async function unsave(f: MyFood) {
    try { await nutritionApi.deleteMyFood(f.food_id); toast.success(`«${f.name}» quitado de Míos`, { description: "Sigue en Recientes si lo has apuntado hace poco." }); load(); }
    catch { toast.error("No se pudo quitar"); }
  }

  async function add() {
    if (!pick) return;
    setBusy(true);
    try {
      if (pick.kind === "saved") await nutritionApi.logMyFood(pick.food.food_id, date, meal, portions);
      else await nutritionApi.repeatEntry(pick.food.entry_id, date, meal, portions);
      toast.success(`${pick.food.name} apuntado`);
      onDone();
    } catch (e) {
      toast.error(e instanceof ValidationError ? e.message : "No se pudo apuntar");
      setBusy(false);
    }
  }

  if (pick) {
    const f = pick.food;
    const k = (v: number | null) => (v == null ? null : Math.round(v * portions * 10) / 10);
    return (
      <div className="p-4 space-y-4">
        <div>
          <p className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>{f.name}</p>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>{Math.round(f.kcal)} kcal{f.grams != null && ` · ${Math.round(f.grams)} g`} por ración</p>
        </div>
        <div className="flex items-center justify-center gap-4">
          <button onClick={() => setPortions(p => Math.max(0.5, p - 0.5))} className="w-12 h-12 rounded-xl flex items-center justify-center"
            style={{ background: "var(--surface-2)", color: "var(--text-primary)" }} aria-label="Menos"><Minus size={20} /></button>
          <div className="w-36 text-center">
            <p className="text-4xl font-black tabular-nums" style={{ color: "var(--text-primary)" }}>{String(portions).replace(".", ",")}</p>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>{portions === 1 ? "ración" : "raciones"}</p>
          </div>
          <button onClick={() => setPortions(p => p + 0.5)} className="w-12 h-12 rounded-xl flex items-center justify-center"
            style={{ background: "var(--surface-2)", color: "var(--text-primary)" }} aria-label="Más"><Plus size={20} /></button>
        </div>
        <div className="grid grid-cols-4 gap-2 text-center">
          {[["kcal", Math.round(f.kcal * portions)], ["Prot.", k(f.protein_g)], ["Hidr.", k(f.carbs_g)], ["Grasa", k(f.fat_g)]].map(([l, v]) => (
            <div key={l as string} className="rounded-xl py-2" style={{ background: "var(--surface-2)" }}>
              <p className="text-base font-black" style={{ color: l === "kcal" ? accents.hl : "var(--text-primary)" }}>{v ?? "—"}</p>
              <p className="text-[10px] uppercase" style={{ color: "var(--text-muted)" }}>{l}</p>
            </div>
          ))}
        </div>
        <div className="flex gap-2">
          <button onClick={() => { setPick(null); setPortions(1); }} className="flex-1 py-3 rounded-xl text-sm font-bold" style={inputStyle}>Volver</button>
          <button onClick={add} disabled={busy} className="flex-1 py-3 rounded-xl text-sm font-black disabled:opacity-50" style={{ background: accents.main, color: "#fff" }}>
            {busy ? "Guardando…" : "Añadir"}
          </button>
        </div>
      </div>
    );
  }

  const match = (name: string) => !q.trim() || name.toLowerCase().includes(q.trim().toLowerCase());
  const savedShown = saved.filter(f => match(f.name));
  const recentShown = recent.filter(r => !r.saved && match(r.name));
  const when = (d: string) => {
    const days = Math.round((Date.now() - new Date(`${d}T12:00:00`).getTime()) / 864e5);
    return days <= 0 ? "hoy" : days === 1 ? "ayer" : `hace ${days} días`;
  };

  return (
    <div className="p-4 space-y-3">
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar en tus platos"
        className="w-full rounded-xl px-3 py-2.5 text-base outline-none" style={inputStyle} />
      {saved.length === 0 && recent.length === 0 && (
        <p className="text-sm text-center py-6" style={{ color: "var(--text-muted)" }}>
          Aquí aparecerá lo que vayas apuntando para repetirlo con un toque. Con la estrella ⭐ lo guardas como plato tuyo.
        </p>
      )}
      {savedShown.length > 0 && <p className="text-[10px] uppercase tracking-widest" style={{ color: "var(--text-muted)" }}>Mis platos</p>}
      {savedShown.map(f => (
        <div key={f.food_id} className="flex items-center gap-2">
          <button onClick={() => { setPick({ kind: "saved", food: f }); setPortions(1); }} className="flex-1 min-w-0 text-left flex items-center gap-3 py-2 px-1 rounded-lg row-hover">
            <Star size={16} fill="currentColor" style={{ color: accents.hl }} className="shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold truncate" style={{ color: "var(--text-primary)" }}>{f.name}</p>
              <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>{f.uses ? `${f.uses} ${f.uses === 1 ? "vez" : "veces"}` : "Sin usar aún"}</p>
            </div>
            <span className="text-xs font-bold shrink-0" style={{ color: accents.hl }}>{Math.round(f.kcal)} kcal</span>
          </button>
          <button onClick={() => unsave(f)} aria-label="Quitar de Míos" style={{ color: "var(--text-muted)" }}><Trash2 size={15} /></button>
        </div>
      ))}
      {recentShown.length > 0 && <p className="text-[10px] uppercase tracking-widest pt-1" style={{ color: "var(--text-muted)" }}>Recientes</p>}
      {recentShown.map(r => (
        <div key={r.entry_id} className="flex items-center gap-2">
          <button onClick={() => { setPick({ kind: "recent", food: r }); setPortions(1); }} className="flex-1 min-w-0 text-left flex items-center gap-3 py-2 px-1 rounded-lg row-hover">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold truncate" style={{ color: "var(--text-primary)" }}>{r.name}</p>
              <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>{when(r.last_date)}{r.times > 1 && ` · ${r.times} veces`}</p>
            </div>
            <span className="text-xs font-bold shrink-0" style={{ color: accents.hl }}>{Math.round(r.kcal)} kcal</span>
          </button>
          <button onClick={() => star(r)} aria-label="Guardar en Míos" title="Guardar en Míos" style={{ color: "var(--text-muted)" }}><Star size={16} /></button>
        </div>
      ))}
    </div>
  );
}
