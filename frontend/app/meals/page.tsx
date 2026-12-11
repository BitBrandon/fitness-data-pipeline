"use client";
// Comidas: what was eaten each day (search, photo or by hand), calories vs goal, and the
// last 30 days of calories next to body weight.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus, Sparkles, Star, Trash2, Warehouse } from "lucide-react";
import { toast } from "sonner";
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import AppShell from "@/components/AppShell";
import LoadingScreen from "@/components/LoadingScreen";
import AddFoodSheet from "@/components/meals/AddFoodSheet";
import { api, WeightRow } from "@/lib/api";
import { useSettings } from "@/lib/settings";
import { useTheme } from "@/lib/theme";
import { DayLog, DayTotal, FoodEntry, Meal, MEAL_LABEL, NutritionConfig, Weekly, localDate, mealForNow, nutritionApi } from "@/lib/nutrition";
import { newId } from "@/lib/training";

const MEALS: Meal[] = ["desayuno", "comida", "merienda", "cena", "picoteo"];

function shiftDate(date: string, days: number) {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return localDate(d);
}

function dayLabel(date: string, today: string) {
  if (date === today) return "Hoy";
  if (date === shiftDate(today, -1)) return "Ayer";
  return new Date(`${date}T12:00:00`).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "short" });
}

/** Calories ring: eaten vs goal. */
function Ring({ value, goal, color }: { value: number; goal: number; color: string }) {
  const r = 52, c = 2 * Math.PI * r;
  const pct = goal > 0 ? Math.min(value / goal, 1) : 0;
  const over = value > goal;
  return (
    <svg width="132" height="132" viewBox="0 0 132 132" className="shrink-0">
      <circle cx="66" cy="66" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="12" />
      <circle cx="66" cy="66" r={r} fill="none" stroke={over ? "#FF3B30" : color} strokeWidth="12" strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - pct)} transform="rotate(-90 66 66)"
        style={{ transition: "stroke-dashoffset 0.8s ease", filter: `drop-shadow(0 0 6px ${color}66)` }} />
      <text x="66" y="62" textAnchor="middle" fontSize="26" fontWeight="900" fill="var(--text-primary)">{Math.round(value)}</text>
      <text x="66" y="82" textAnchor="middle" fontSize="11" fill="var(--text-muted)">de {goal} kcal</text>
    </svg>
  );
}

export default function MealsPage() {
  const router = useRouter();
  const { accents } = useTheme();
  const { settings, update } = useSettings();
  const [config, setConfig] = useState<NutritionConfig | null>(null);
  const [date, setDate] = useState(localDate());
  const [log, setLog] = useState<DayLog | null>(null);
  const [summary, setSummary] = useState<DayTotal[]>([]);
  const [weekly, setWeekly] = useState<Weekly | null>(null);
  const [weights, setWeights] = useState<WeightRow[]>([]);
  const [adding, setAdding] = useState<Meal | null>(null);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalText, setGoalText] = useState("");
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  const today = config?.today ?? localDate();
  const goal = settings.kcalIntakeGoal;

  const loadDay = useCallback(async (d: string) => {
    try { setLog(await nutritionApi.day(d)); }
    catch { toast.error("No se pudieron cargar las comidas", { description: "¿Hay conexión?" }); }
  }, []);

  const loadSummary = useCallback(() => {
    nutritionApi.summary(30).then(setSummary).catch(() => {});
    nutritionApi.weekly().then(setWeekly).catch(() => {});
  }, []);

  async function saveAsMine(e: FoodEntry) {
    try {
      await nutritionApi.saveMyFood(newId("mf_"), { name: e.name, grams: e.grams, kcal: e.kcal, protein_g: e.protein_g, carbs_g: e.carbs_g, fat_g: e.fat_g, code: e.code });
      toast.success(`«${e.name}» guardado en Míos`, { description: "Lo encontrarás en Añadir → Míos." });
    } catch { toast.error("No se pudo guardar", { description: "¿Hay conexión?" }); }
  }

  useEffect(() => {
    if (!localStorage.getItem("token")) { router.replace("/login"); return; }
    nutritionApi.config().then(c => { setConfig(c); setDate(c.today); }).catch(() => setConfig({ meals: MEALS, photo_analysis: false, today: localDate() }));
    loadSummary();
    api.weight().then(setWeights).catch(() => {});
  }, [router, loadSummary]);

  useEffect(() => { loadDay(date); }, [date, loadDay]);

  const chart = useMemo(() => {
    const byDate = new Map(summary.map(s => [s.date, s.kcal]));
    const w = new Map(weights.map(x => [x.date, x.weight]));
    return Array.from({ length: 30 }, (_, i) => {
      const d = shiftDate(today, i - 29);
      return { date: d, label: d.slice(8) + "/" + d.slice(5, 7), kcal: byDate.get(d) ?? null, weight: w.get(d) ?? null };
    });
  }, [summary, weights, today]);

  if (!log || !config) return <LoadingScreen color={accents.hl} />;

  async function remove(entryId: string, name: string) {
    try {
      await nutritionApi.deleteEntry(entryId);
      setConfirmDel(null);
      toast.success(`${name} quitado`);
      loadDay(date); loadSummary();
    } catch { toast.error("No se pudo quitar", { description: "¿Hay conexión?" }); }
  }

  function saveGoal() {
    const n = Number(goalText);
    if (Number.isFinite(n) && n >= 800 && n <= 8000) update({ kcalIntakeGoal: Math.round(n) });
    setEditingGoal(false);
  }

  const t = log.totals;
  const left = goal - t.kcal;
  const loggedDays = summary.filter(s => s.kcal > 0);
  const avg = loggedDays.length ? Math.round(loggedDays.reduce((a, s) => a + s.kcal, 0) / loggedDays.length) : null;
  const card = { background: "var(--surface)", border: "1px solid var(--border-col)" };

  return (
    <AppShell>
      <main className="max-w-2xl mx-auto px-4 py-5 space-y-4">
        {/* header + day switcher */}
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[9px] tracking-[0.3em] font-semibold uppercase" style={{ color: accents.hl }}>Registro</p>
            <h1 className="text-xl font-black" style={{ color: "var(--text-primary)" }}>Comidas</h1>
          </div>
          <div className="flex items-center gap-1 rounded-xl px-1 py-1" style={card}>
            <button onClick={() => setDate(shiftDate(date, -1))} className="p-1.5" aria-label="Día anterior" style={{ color: "var(--text-muted)" }}><ChevronLeft size={18} /></button>
            <button onClick={() => setDate(today)} className="text-xs font-bold px-1 capitalize min-w-20" style={{ color: "var(--text-primary)" }}>{dayLabel(date, today)}</button>
            <button onClick={() => setDate(shiftDate(date, 1))} disabled={date >= today} className="p-1.5 disabled:opacity-30" aria-label="Día siguiente" style={{ color: "var(--text-muted)" }}><ChevronRight size={18} /></button>
          </div>
        </div>

        {/* calories ring + macros */}
        <div className="rounded-2xl lift p-4 flex items-center gap-4" style={card}>
          <Ring value={t.kcal} goal={goal} color={accents.main} />
          <div className="flex-1 min-w-0 space-y-2.5">
            {editingGoal ? (
              <div className="flex gap-2">
                <input autoFocus value={goalText} onChange={e => setGoalText(e.target.value)} inputMode="numeric"
                  onKeyDown={e => e.key === "Enter" && saveGoal()}
                  className="w-24 rounded-lg px-2 py-1 text-sm outline-none" style={{ background: "var(--surface-2)", color: "var(--text-primary)" }} />
                <button onClick={saveGoal} className="text-xs font-bold px-2 rounded-lg" style={{ background: accents.main, color: "#fff" }}>OK</button>
              </div>
            ) : (
              <button onClick={() => { setGoalText(String(goal)); setEditingGoal(true); }} className="text-left">
                <p className="text-lg font-black leading-tight" style={{ color: left >= 0 ? "var(--text-primary)" : "#FF3B30" }}>
                  {left >= 0 ? `Quedan ${Math.round(left)} kcal` : `${Math.round(-left)} kcal de más`}
                </p>
                <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>Objetivo {goal} kcal · toca para cambiarlo</p>
              </button>
            )}
            {([["Proteína", t.protein_g, accents.hl], ["Hidratos", t.carbs_g, accents.light], ["Grasa", t.fat_g, accents.hl2]] as const).map(([label, v, color]) => (
              <div key={label} className="flex items-center gap-2 text-xs">
                <span className="w-16" style={{ color: "var(--text-muted)" }}>{label}</span>
                <span className="font-bold tabular-nums" style={{ color }}>{Math.round(v ?? 0)} g</span>
              </div>
            ))}
          </div>
        </div>

        {/* meals of the day */}
        {MEALS.map(m => {
          const entries = log.meals[m] ?? [];
          const kcal = entries.reduce((a, e) => a + e.kcal, 0);
          return (
            <section key={m} className="rounded-2xl overflow-hidden lift" style={card}>
              <div className="px-4 py-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>{MEAL_LABEL[m]}</p>
                  {entries.length > 0 && <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>{Math.round(kcal)} kcal</p>}
                </div>
                <button onClick={() => setAdding(m)} className="flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-xl"
                  style={{ background: "var(--surface-2)", color: accents.hl }}>
                  <Plus size={14} /> Añadir
                </button>
              </div>
              {entries.map(e => (
                <div key={e.entry_id} className="px-4 py-2.5 flex items-center gap-3" style={{ borderTop: "1px solid var(--border-col)" }}>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm truncate flex items-center gap-1.5" style={{ color: "var(--text-primary)" }}>
                      {e.source === "ia" && <Sparkles size={12} style={{ color: accents.hl }} />}{e.source === "despensa" && <Warehouse size={12} style={{ color: accents.light }} />}{e.name}
                    </p>
                    <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                      {e.grams != null && `${Math.round(e.grams)} g · `}P {Math.round(e.protein_g ?? 0)} · H {Math.round(e.carbs_g ?? 0)} · G {Math.round(e.fat_g ?? 0)}
                    </p>
                  </div>
                  <span className="text-sm font-black tabular-nums" style={{ color: "var(--text-primary)" }}>{Math.round(e.kcal)}</span>
                  <button onClick={() => saveAsMine(e)} aria-label="Guardar en Míos" title="Guardar en Míos" style={{ color: "var(--text-muted)" }}><Star size={15} /></button>
                  {confirmDel === e.entry_id ? (
                    <button onClick={() => remove(e.entry_id, e.name)} className="text-[11px] font-bold px-2 py-1 rounded-lg" style={{ background: accents.hl2, color: "#fff" }}>Quitar</button>
                  ) : (
                    <button onClick={() => setConfirmDel(e.entry_id)} aria-label="Quitar" style={{ color: "var(--text-muted)" }}><Trash2 size={15} /></button>
                  )}
                </div>
              ))}
            </section>
          );
        })}

        {/* this week */}
        {weekly && weekly.this_week.days_logged > 0 && <WeekCard weekly={weekly} goal={goal} today={today} card={card} />}

        {/* 30 days: calories vs weight */}
        <div className="rounded-2xl lift p-4 space-y-2" style={card}>
          <div className="flex items-end justify-between">
            <p className="text-[9px] uppercase tracking-[0.25em] font-semibold" style={{ color: "var(--text-muted)" }}>Calorías y peso · 30 días</p>
            {avg != null && <p className="text-xs" style={{ color: "var(--text-muted)" }}>Media <b style={{ color: "var(--text-primary)" }}>{avg}</b> kcal</p>}
          </div>
          {loggedDays.length === 0 ? (
            <p className="text-sm text-center py-6" style={{ color: "var(--text-muted)" }}>Cuando apuntes comidas, aquí verás cómo cuadran con tu peso.</p>
          ) : (
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chart} margin={{ top: 5, right: 0, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 9, fill: "var(--chart-tick)" }} interval={4} tickLine={false} axisLine={false} />
                  <YAxis yAxisId="k" tick={{ fontSize: 9, fill: "var(--chart-tick)" }} tickLine={false} axisLine={false} />
                  <YAxis yAxisId="w" orientation="right" domain={["dataMin - 1", "dataMax + 1"]} tick={{ fontSize: 9, fill: "var(--chart-tick)" }} tickLine={false} axisLine={false} width={30} />
                  <Tooltip cursor={{ fill: "rgba(128,128,128,0.15)" }} contentStyle={{ background: "var(--tooltip-bg)", border: "1px solid var(--border-col)", borderRadius: 12, fontSize: 12, color: "var(--tooltip-text)" }}
                    formatter={(v, n) => [n === "kcal" ? `${v} kcal` : `${v} kg`, n === "kcal" ? "Comido" : "Peso"]} />
                  <ReferenceLine yAxisId="k" y={goal} stroke={accents.hl} strokeDasharray="4 4" />
                  <Bar yAxisId="k" dataKey="kcal" fill={accents.main} radius={[4, 4, 0, 0]} />
                  <Line yAxisId="w" dataKey="weight" stroke={accents.hl} strokeWidth={2} dot={{ r: 2 }} connectNulls type="monotone" />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <button onClick={() => setAdding(mealForNow())}
          className="w-full py-4 rounded-2xl text-base font-black flex items-center justify-center gap-2"
          style={{ background: `linear-gradient(135deg,${accents.main},${accents.light})`, color: "#fff", boxShadow: "0 0 18px var(--c-glow)" }}>
          <Plus size={18} /> Apuntar comida
        </button>
      </main>

      {adding && (
        <AddFoodSheet date={date} initialMeal={adding} photoEnabled={config.photo_analysis}
          onClose={() => setAdding(null)} onSaved={() => { loadDay(date); loadSummary(); }} />
      )}
    </AppShell>
  );
}

const WEEKDAY = ["D", "L", "M", "X", "J", "V", "S"];

/** Last 7 days: one bar per day against the goal, averages over the days that were logged, vs the week before, weight. */
function WeekCard({ weekly, goal, today, card }: { weekly: Weekly; goal: number; today: string; card: React.CSSProperties }) {
  const { accents } = useTheme();
  const w = weekly.this_week, prev = weekly.prev_week;
  const top = Math.max(goal * 1.25, ...weekly.days.map(d => d.kcal ?? 0));
  const diff = w.avg_kcal != null && prev.avg_kcal != null ? w.avg_kcal - prev.avg_kcal : null;
  const vsGoal = w.avg_kcal != null ? w.avg_kcal - goal : null;
  const change = weekly.weight.change_vs_week_ago;
  const stat = (label: string, value: string, sub?: string, color?: string) => (
    <div className="rounded-xl p-3" style={{ background: "var(--surface-2)" }}>
      <p className="text-[9px] uppercase tracking-widest" style={{ color: "var(--text-muted)" }}>{label}</p>
      <p className="text-lg font-black tabular-nums leading-tight" style={{ color: color ?? "var(--text-primary)" }}>{value}</p>
      {sub && <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>{sub}</p>}
    </div>
  );
  return (
    <div className="rounded-2xl p-4 space-y-3 lift" style={card}>
      <div className="flex items-end justify-between">
        <p className="text-[9px] uppercase tracking-[0.25em] font-semibold" style={{ color: "var(--text-muted)" }}>Esta semana</p>
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>{w.days_logged} de 7 días apuntados</p>
      </div>
      <div className="relative flex items-end gap-1.5 h-28">
        <div className="absolute left-0 right-0 border-t border-dashed" style={{ bottom: `${(goal / top) * 100}%`, borderColor: accents.hl }} />
        {weekly.days.map(d => {
          const dow = new Date(`${d.date}T12:00:00`).getDay();
          const pct = d.kcal != null ? Math.max(4, (d.kcal / top) * 100) : 0;
          return (
            <div key={d.date} className="flex-1 flex flex-col items-center justify-end h-full gap-1">
              <div className="w-full rounded-t-md transition-all"
                style={{ height: d.kcal != null ? `${pct}%` : "4px", background: d.kcal == null ? "var(--surface-2)" : d.kcal > goal ? "#FF3B30" : accents.main,
                         opacity: d.kcal == null ? 1 : d.date === today ? 1 : 0.8 }}
                title={d.kcal != null ? `${Math.round(d.kcal)} kcal` : "Sin apuntar"} />
              <span className="text-[10px] font-bold" style={{ color: d.date === today ? accents.hl : "var(--text-muted)" }}>{WEEKDAY[dow]}</span>
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {stat("Media diaria", w.avg_kcal != null ? `${w.avg_kcal} kcal` : "—",
          vsGoal != null ? `${vsGoal > 0 ? "+" : ""}${Math.round(vsGoal)} frente al objetivo` : undefined, vsGoal != null && vsGoal > 0 ? "#FF3B30" : "#00C950")}
        {stat("Proteína media", w.avg_protein_g != null ? `${Math.round(w.avg_protein_g)} g` : "—",
          w.avg_carbs_g != null ? `H ${Math.round(w.avg_carbs_g)} · G ${Math.round(w.avg_fat_g ?? 0)}` : undefined)}
        {stat("Frente a la semana pasada", diff != null ? `${diff > 0 ? "+" : ""}${Math.round(diff)} kcal` : "—",
          prev.avg_kcal != null ? `antes: ${prev.avg_kcal} kcal/día` : "no hay datos de la anterior")}
        {stat("Peso", change != null ? `${change > 0 ? "+" : ""}${String(change).replace(".", ",")} kg` : weekly.weight.latest != null ? `${String(weekly.weight.latest).replace(".", ",")} kg` : "—",
          change != null ? "en 7 días" : "sin dato de hace una semana")}
      </div>
      <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>La media cuenta solo los días que has apuntado: un día vacío es «sin apuntar», no ayuno.</p>
    </div>
  );
}
