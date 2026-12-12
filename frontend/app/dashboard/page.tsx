"use client";
import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { api, ActivityRow, HeartRateRow, HealthRow, SleepRow, WeeklyRow } from "@/lib/api";
import { StepsChart, HeartRateChart, SleepChart, VolumeChart, Sparkline } from "@/components/Charts";
import AppShell from "@/components/AppShell";
import LoadingScreen from "@/components/LoadingScreen";
import { useSettings } from "@/lib/settings";
import { useTheme } from "@/lib/theme";
import { AlertTriangle, ChartLine, Dumbbell, Flame, Play, Scale } from "lucide-react";
import { toast } from "sonner";
import NumberFlow from "@number-flow/react";
import { extraApi } from "@/lib/extra";
import { loadActive, newWorkout, saveActive } from "@/lib/training";

const DEFAULT_STEP_GOAL    = 8000;
const DEFAULT_CAL_GOAL     = 3000;  // total calories (BMR + active), as the Fitbit app shows
const DEFAULT_SLEEP_GOAL_H = 8;
const REFRESH_MS           = 5 * 60_000;  // backend syncs the watch every 15 min

/** YYYY-MM-DD in the device's local timezone (toISOString would give the UTC date). */
function localDateStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Buenos días";
  if (h < 20) return "Buenas tardes";
  return "Buenas noches";
}

function calcStreak(activity: ActivityRow[], stepGoal: number): number {
  const sorted = [...activity].sort((a, b) => b.date.localeCompare(a.date));
  let streak = 0;
  for (const r of sorted) { if (r.steps >= stepGoal) streak++; else break; }
  return streak;
}

function sleepScore(row: SleepRow, goalH: number): number {
  const total = row.deep_min + row.rem_min + row.light_min;
  const dur  = Math.min(50, (row.duration_hours / goalH) * 50);
  const qual = total > 0 ? Math.min(50, ((row.deep_min + row.rem_min) / total) * 50) : 0;
  return Math.round(dur + qual);
}

/* ── Animated ring ── */
function Ring({ pct, color, icon, label, value, delay = 0 }: {
  pct: number; color: string; icon: string; label: string; value: string; delay?: number;
}) {
  const [a, setA] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setA(pct), delay + 100);
    return () => clearTimeout(t);
  }, [pct, delay]);
  const r = 38, circ = 2 * Math.PI * r;
  const offset = circ * (1 - Math.min(1, a));
  return (
    <div className="flex flex-col items-center gap-2 animate-fade-up" style={{ animationDelay: `${delay}ms` }}>
      <div className="relative">
        <svg width="96" height="96" viewBox="0 0 96 96">
          <circle cx="48" cy="48" r={r} fill="none" stroke="var(--border-col)" strokeWidth={7} />
          <circle cx="48" cy="48" r={r} fill="none" stroke={color} strokeWidth={7}
            strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round"
            transform="rotate(-90 48 48)"
            style={{ transition: "stroke-dashoffset 1s cubic-bezier(0.34,1.2,0.64,1)", filter: `drop-shadow(0 0 4px ${color}80)` }}
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-2xl">{icon}</span>
      </div>
      <p className="text-sm font-black" style={{ color }}>{value}</p>
      <p className="text-[9px] tracking-widest uppercase" style={{ color: "var(--text-muted)" }}>{label}</p>
    </div>
  );
}

/* ── Stat tile with sparkline ── */
function StatTile({ icon, label, value, unit, color, spark, delay = 0 }: {
  icon: string; label: string; value: string | number; unit?: string;
  color: string; spark: number[]; delay?: number;
}) {
  return (
    <div className="rounded-2xl lift p-4 flex flex-col justify-between overflow-hidden animate-fade-up"
      style={{
        background: "var(--surface)",
        border: "1px solid var(--border-col)",
        animationDelay: `${delay}ms`,
        minHeight: 100,
      }}>
      <div className="flex items-center justify-between mb-1">
        <span className="text-base">{icon}</span>
        <span className="text-[9px] uppercase tracking-widest" style={{ color: "var(--text-muted)" }}>{label}</span>
      </div>
      <p className="text-2xl font-black leading-none" style={{ color }}>
        {value}<span className="text-xs font-normal ml-1" style={{ color: "var(--text-muted)" }}>{unit}</span>
      </p>
      <div className="mt-2 -mx-4 -mb-4">
        <Sparkline data={spark} color={color} height={36} />
      </div>
    </div>
  );
}

/* ── Weight bottom sheet ── */
function WeightSheet({ onClose, onSaved, mainColor }: {
  onClose: () => void; onSaved: () => void; mainColor: string;
}) {
  const [val, setVal] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  async function save() {
    const w = parseFloat(val);
    if (!w || w < 20 || w > 300) return;
    setSaving(true);
    try {
      await api.logWeight(w);
      setDone(true);
      toast.success(`Peso guardado: ${w} kg`);
      setTimeout(() => { onSaved(); onClose(); }, 800);
    } catch { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end" onClick={onClose}>
      <div className="w-full rounded-t-3xl p-6 space-y-5 animate-fade-up"
        style={{ background: "var(--surface)", border: "1px solid var(--border-col)", boxShadow: "0 -8px 40px rgba(0,0,0,0.4)" }}
        onClick={e => e.stopPropagation()}>
        <div className="w-10 h-1 rounded-full mx-auto" style={{ background: "var(--border-col)" }} />
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold" style={{ color: "var(--text-primary)" }}>Registrar peso</h2>
          <button onClick={onClose} className="text-xl" style={{ color: "var(--text-muted)" }}>×</button>
        </div>
        <div className="flex items-center gap-3">
          <input type="number" step="0.1" min="20" max="300" value={val}
            onChange={e => setVal(e.target.value)} onKeyDown={e => e.key === "Enter" && save()}
            className="flex-1 rounded-2xl px-4 py-4 text-3xl font-bold text-center focus:outline-none"
            style={{ background: "var(--surface-2)", border: `1px solid var(--c-main)`, color: "var(--text-primary)", boxShadow: "0 0 12px var(--c-glow)" }}
            placeholder="70.5" autoFocus />
          <span className="text-xl font-semibold" style={{ color: "var(--text-muted)" }}>kg</span>
        </div>
        <button onClick={save} disabled={!val || saving}
          className="w-full py-3.5 rounded-2xl font-bold text-white transition-all disabled:opacity-40"
          style={{ background: done ? "#00C950" : `linear-gradient(135deg,${mainColor},${mainColor}CC)`, boxShadow: "0 0 16px var(--c-glow)" }}>
          {done ? "✓ Guardado" : saving ? "Guardando..." : "Guardar"}
        </button>
      </div>
    </div>
  );
}

/* ══════════════════════════════════ PAGE ══════════════════════════════════ */
export default function Dashboard() {
  const router = useRouter();
  const [training, setTraining] = useState(false);  // a workout in progress on this phone
  useEffect(() => { setTraining(!!loadActive()); }, []);
  // exercise the watch does not count + the injury note
  const [extraKcal, setExtraKcal] = useState(0);
  const [injury, setInjury] = useState("");
  useEffect(() => {
    extraApi.list(1).then(r => setExtraKcal(r.reduce((a, e) => a + e.kcal, 0))).catch(() => {});
    extraApi.getInjury().then(setInjury).catch(() => {});
  }, []);

  function startTraining() {
    if (!loadActive()) saveActive(newWorkout());
    router.push("/workouts/entrenar");
  }
  const { accents } = useTheme();
  const [activity, setActivity]     = useState<ActivityRow[]>([]);
  const [heartRate, setHeartRate]   = useState<HeartRateRow[]>([]);
  const [sleep, setSleep]           = useState<SleepRow[]>([]);
  const [health, setHealth]         = useState<HealthRow[]>([]);
  const [weekly, setWeekly]         = useState<WeeklyRow[]>([]);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState("");
  const [showWeight, setShowWeight] = useState(false);
  const { settings } = useSettings();

  const STEP_GOAL    = settings.stepGoal   ?? DEFAULT_STEP_GOAL;
  const CAL_GOAL     = settings.calGoal    ?? DEFAULT_CAL_GOAL;
  const SLEEP_GOAL_H = settings.sleepGoalH ?? DEFAULT_SLEEP_GOAL_H;
  const username     = typeof window !== "undefined" ? (localStorage.getItem("username") ?? "") : "";

  const loadData = useCallback(async (silent = false) => {
    if (!silent) { setLoading(true); setError(""); }
    try {
      const [act, hr, sl, hl, wk] = await Promise.all([
        api.activity(), api.heartRate(), api.sleep(), api.healthMetrics(), api.weeklyVolume(),
      ]);
      setActivity(act.sort((a, b) => a.date.localeCompare(b.date)));
      setHeartRate(hr.sort((a, b) => a.date.localeCompare(b.date)));
      setSleep(sl.sort((a, b) => a.date.localeCompare(b.date)));
      setHealth(hl.sort((a, b) => a.date.localeCompare(b.date)));
      setWeekly(wk.sort((a, b) => a.week.localeCompare(b.week)));
    } catch (e) {
      if (silent) return;  // background refresh: keep showing the last data
      const msg = (e as Error).message ?? "";
      if (msg.includes("Timeout") || msg.includes("fetch") || msg.includes("network")) {
        setError("No se puede conectar al servidor.");
      } else { router.replace("/login"); }
    } finally { if (!silent) setLoading(false); }
  }, [router]);

  useEffect(() => {
    loadData();
    const id = setInterval(() => loadData(true), REFRESH_MS);
    return () => clearInterval(id);
  }, [loadData]);

  if (loading) return <LoadingScreen />;

  if (error) return (
    <div className="min-h-screen flex items-center justify-center px-6" style={{ background: "var(--bg)" }}>
      <div className="max-w-sm text-center space-y-4">
        <div className="text-5xl">📡</div>
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>{error}</p>
        <button onClick={() => loadData()} className="px-6 py-2.5 rounded-xl text-sm font-medium text-white"
          style={{ background: `linear-gradient(135deg,${accents.main},${accents.main}CC)`, boxShadow: "0 0 16px var(--c-glow)" }}>
          Reintentar
        </button>
      </div>
    </div>
  );

  /* ── derive today's data ── */
  const todayStr    = localDateStr();
  const today       = activity.find(r => r.date === todayStr) ?? activity[activity.length - 1];
  const latestHR    = heartRate.find(r => r.date === todayStr) ?? heartRate[heartRate.length - 1];
  const lastSleep   = sleep[sleep.length - 1];
  const lastResting = [...heartRate].reverse().find(r => r.resting_hr)?.resting_hr ?? null;
  const lastHealth  = [...health].reverse().find(r => r.hrv_ms || r.spo2_avg) ?? null;
  const hrvWeek     = health.slice(-7).map(r => r.hrv_ms).filter((v): v is number => v != null);
  const hrvAvg7     = hrvWeek.length ? hrvWeek.reduce((s, v) => s + v, 0) / hrvWeek.length : null;
  const isStale     = today?.date !== todayStr;
  const streak      = calcStreak(activity, STEP_GOAL);
  const sScore      = lastSleep ? sleepScore(lastSleep, SLEEP_GOAL_H) : null;

  const stepPct     = today ? Math.min(100, Math.round((today.steps / STEP_GOAL) * 100)) : 0;
  const calPct      = today ? Math.min(100, Math.round((today.calories / CAL_GOAL) * 100)) : 0;

  const stepSpark   = activity.slice(-7).map(r => r.steps);
  const calSpark    = activity.slice(-7).map(r => r.calories);
  const hrSpark     = heartRate.slice(-7).map(r => r.hr_avg);

  const sScoreColor = sScore !== null
    ? (sScore >= 80 ? "#00C950" : sScore >= 60 ? accents.hl : accents.hl2)
    : "var(--text-muted)";

  return (
    <AppShell>
      {showWeight && <WeightSheet onClose={() => setShowWeight(false)} onSaved={loadData} mainColor={accents.main} />}

      <main className="max-w-2xl mx-auto px-4 py-5 space-y-4">

        {/* ── HEADER ── */}
        <div className="animate-fade-up flex items-end justify-between gap-3 pt-1">
          <div>
            <p className="text-sm first-letter:uppercase" style={{ color: "var(--text-muted)" }}>
              {new Date().toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" })}
            </p>
            <h1 className="text-[2rem] leading-[1.05] font-black mt-0.5" style={{ color: "var(--text-primary)" }}>
              {greeting()}{username ? <>,<br /><span style={{ color: "var(--c-hl)" }}>{username.charAt(0).toUpperCase() + username.slice(1)}</span></> : ""}
            </h1>
          </div>
          {injury && (
            <span className="flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold shrink-0 max-w-[45%]" style={{ background: "#FF9F0A22", color: "#FF9F0A" }} title={injury}>
              <span>🩹</span><span className="truncate">{injury}</span>
            </span>
          )}
          {streak > 0 && (
            <span className="flex items-center gap-1 px-3 py-1.5 rounded-full text-sm font-black shrink-0"
              style={{ background: `${accents.hl2}22`, color: accents.hl2 }}>
              <Flame size={15} /> {streak} {streak === 1 ? "día" : "días"}
            </span>
          )}
        </div>
        {isStale && today && (
          <p className="text-xs" style={{ color: accents.hl2 }}>
            <span className="inline-flex items-center gap-1"><AlertTriangle size={12} /> Último dato: {today.date} — sincroniza para actualizar</span>
          </p>
        )}

        {/* ── HERO: STEPS + the big button ── */}
        <div className="relative overflow-hidden rounded-[1.9rem] p-5 animate-fade-up" style={{
          background: `radial-gradient(100% 120% at 100% 0%, ${accents.main}AA, transparent 62%), radial-gradient(80% 90% at 0% 100%, ${accents.light}33, transparent 70%), var(--bg-solid)`,
          boxShadow: `inset 0 1px 0 rgba(255,255,255,0.1), 0 20px 50px -22px ${accents.main}`,
          border: `1px solid ${accents.main}55`,
          animationDelay: "50ms",
        }}>
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.14em]" style={{ color: "var(--text-muted)" }}>Pasos hoy</p>
              <p className="text-[3.4rem] font-black leading-none mt-1 tabular-nums" style={{ color: "var(--text-primary)" }}>
                {today?.steps != null ? <NumberFlow value={today.steps} locales="es-ES" /> : "—"}
              </p>
              <p className="text-sm mt-2" style={{ color: "var(--text-muted)" }}>de {STEP_GOAL.toLocaleString("es-ES")}</p>
            </div>
            <div className="relative shrink-0" style={{ width: 112, height: 112 }}>
              <svg width="112" height="112" viewBox="0 0 112 112" style={{ transform: "rotate(-90deg)" }}>
                <circle cx="56" cy="56" r="48" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="9" />
                <circle cx="56" cy="56" r="48" fill="none" strokeWidth="9" strokeLinecap="round"
                  stroke={stepPct >= 100 ? "#00E060" : "var(--c-hl)"} strokeDasharray={`${(stepPct / 100) * 301.6} 301.6`}
                  style={{ transition: "stroke-dasharray 1.2s cubic-bezier(0.22,1,0.36,1)", filter: "drop-shadow(0 0 6px var(--c-glow))" }} />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center text-xl font-black" style={{ color: "var(--text-primary)" }}>{stepPct}%</div>
            </div>
          </div>

          <div className="flex gap-x-4 gap-y-1 flex-wrap text-sm mt-4" style={{ color: "var(--text-muted)" }}>
            {today?.distance_km != null && today.distance_km > 0 && (
              <span>📍 <strong style={{ color: "var(--text-primary)" }}>{today.distance_km.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong> km</span>
            )}
            {today?.active_minutes != null && today.active_minutes > 0 && (
              <span>⚡ <strong style={{ color: "var(--text-primary)" }}>{today.active_minutes}</strong> min activos</span>
            )}
            {today?.calories != null && (
              <span>🔥 <strong style={{ color: "var(--text-primary)" }}>{Math.round(today.calories).toLocaleString("es-ES")}</strong> kcal{extraKcal > 0 && <b style={{ color: "var(--c-hl)" }}> +{extraKcal} extra</b>}</span>
            )}
          </div>

          <div className="flex gap-2 mt-5">
            <button onClick={startTraining}
              className="flex-1 rounded-2xl py-3.5 flex items-center justify-center gap-2 font-black text-base"
              style={{ background: "var(--c-hl)", color: "#1a1200", boxShadow: "0 10px 26px -10px var(--c-hl)" }}>
              {training ? <><Play size={18} /> Continuar entreno</> : <><Dumbbell size={18} /> Entrenar</>}
            </button>
            <button onClick={() => setShowWeight(true)} aria-label="Registrar peso" title="Registrar peso"
              className="w-14 rounded-2xl flex items-center justify-center" style={{ background: "rgba(255,255,255,0.1)", color: "var(--text-primary)" }}>
              <Scale size={20} />
            </button>
            <a href="/activity" aria-label="Ver historial" title="Ver historial"
              className="w-14 rounded-2xl flex items-center justify-center" style={{ background: "rgba(255,255,255,0.1)", color: "var(--text-primary)" }}>
              <ChartLine size={20} />
            </a>
          </div>
        </div>

        {/* ── STAT TILES ── */}
        <div className="grid grid-cols-3 gap-3">
          <StatTile icon="🔥" label="Calorías" value={today?.calories ? Math.round(today.calories).toLocaleString() : "—"}
            unit="kcal" color={accents.hl2} spark={calSpark} delay={100} />
          <StatTile icon="❤️" label="Pulso medio" value={latestHR?.hr_avg ? Math.round(latestHR.hr_avg) : "—"}
            unit="bpm" color={accents.light} spark={hrSpark} delay={160} />
          <StatTile icon="🌙" label="Sueño" value={lastSleep?.duration_hours ?? "—"}
            unit="h" color={accents.hl} spark={sleep.slice(-7).map(r => r.duration_hours)} delay={220} />
        </div>

        {/* ── RECOVERY ── */}
        {(lastResting || lastHealth) && (
          <div className="rounded-2xl lift px-5 py-4 animate-fade-up" style={{
            background: "var(--surface)",
            border: "1px solid var(--border-col)",
            animationDelay: "250ms",
          }}>
            <p className="text-[9px] uppercase tracking-widest mb-3" style={{ color: "var(--text-muted)" }}>
              Recuperación{lastHealth ? ` · ${lastHealth.date}` : ""}
            </p>
            <div className="grid grid-cols-4 gap-2 text-center">
              {[
                { label: "Reposo", value: lastResting ? Math.round(lastResting) : null, unit: "bpm", color: accents.light },
                { label: "VFC", value: lastHealth?.hrv_ms != null ? Math.round(lastHealth.hrv_ms) : null, unit: "ms", color: accents.main,
                  hint: hrvAvg7 != null ? `media 7d ${Math.round(hrvAvg7)}` : undefined },
                { label: "SpO2", value: lastHealth?.spo2_avg != null ? lastHealth.spo2_avg.toFixed(1) : null, unit: "%", color: accents.hl },
                { label: "Respir.", value: lastHealth?.respiratory_rate != null ? lastHealth.respiratory_rate.toFixed(1) : null, unit: "/min", color: accents.hl2 },
              ].map(m => (
                <div key={m.label}>
                  <p className="text-lg font-black leading-none" style={{ color: m.value != null ? m.color : "var(--text-muted)" }}>
                    {m.value ?? "—"}<span className="text-[10px] font-medium ml-0.5" style={{ color: "var(--text-muted)" }}>{m.unit}</span>
                  </p>
                  <p className="text-[9px] uppercase tracking-widest mt-1" style={{ color: "var(--text-muted)" }}>{m.label}</p>
                  {m.hint && <p className="text-[9px] mt-0.5" style={{ color: "var(--text-muted)" }}>{m.hint}</p>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── SLEEP DETAIL ── */}
        {lastSleep && (
          <div className="rounded-2xl lift px-5 py-4 animate-fade-up" style={{
            background: "var(--surface)",
            border: "1px solid var(--border-col)",
            animationDelay: "280ms",
          }}>
            <div className="flex items-center justify-between mb-3">
              <p className="text-[9px] uppercase tracking-widest" style={{ color: "var(--text-muted)" }}>
                Última noche · {lastSleep.date}
              </p>
              {sScore !== null && (
                <span className="text-xs font-black px-2 py-0.5 rounded-lg"
                  style={{
                    background: sScore >= 80 ? "rgba(0,201,80,0.15)" : sScore >= 60 ? `${accents.hl}26` : `${accents.hl2}26`,
                    color: sScoreColor,
                    border: `1px solid ${sScore >= 80 ? "rgba(0,201,80,0.3)" : sScore >= 60 ? `${accents.hl}4D` : `${accents.hl2}4D`}`,
                  }}>
                  Score {sScore}
                </span>
              )}
            </div>

            {/* Phase bar */}
            <div className="flex h-3 rounded-full overflow-hidden gap-px mb-3">
              {[
                { min: lastSleep.deep_min,  color: accents.main,          label: "Profundo" },
                { min: lastSleep.rem_min,   color: accents.light,         label: "REM" },
                { min: lastSleep.light_min, color: "var(--border-col)",   label: "Ligero" },
                { min: lastSleep.awake_min, color: "var(--surface-2)",    label: "Despierto" },
              ].map(s => {
                const total = lastSleep.deep_min + lastSleep.rem_min + lastSleep.light_min + lastSleep.awake_min;
                const w = total > 0 ? (s.min / total) * 100 : 0;
                return w > 0 ? (
                  <div key={s.label} title={`${s.label}: ${s.min}min`}
                    style={{ width: `${w}%`, background: s.color, minWidth: 2 }} />
                ) : null;
              })}
            </div>

            <div className="flex gap-4 text-xs flex-wrap">
              {[
                { label: "Profundo", min: lastSleep.deep_min,  color: accents.main },
                { label: "REM",      min: lastSleep.rem_min,   color: accents.light },
                { label: "Ligero",   min: lastSleep.light_min, color: "var(--text-muted)" },
              ].map(s => (
                <span key={s.label} className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: s.color }} />
                  <span style={{ color: "var(--text-muted)" }}>{s.label}</span>
                  <strong style={{ color: "var(--text-primary)" }}>{s.min}m</strong>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* ── GOAL RINGS ── */}
        <div className="rounded-2xl lift py-5 px-4 animate-fade-up" style={{
          background: "var(--surface)",
          border: "1px solid var(--border-col)",
          animationDelay: "320ms",
        }}>
          <p className="text-[9px] uppercase tracking-widest text-center mb-4" style={{ color: "var(--text-muted)" }}>
            Objetivos del día
          </p>
          <div className="grid grid-cols-4 gap-1">
            <Ring pct={today ? today.steps / STEP_GOAL : 0}
              color={accents.main} icon="👟" label="Pasos"
              value={today ? `${stepPct}%` : "—"} delay={0} />
            <Ring pct={today ? today.calories / CAL_GOAL : 0}
              color={accents.hl2} icon="🔥" label="Cal"
              value={today ? `${calPct}%` : "—"} delay={80} />
            <Ring pct={lastSleep ? lastSleep.duration_hours / SLEEP_GOAL_H : 0}
              color={accents.hl} icon="🌙" label="Sueño"
              value={lastSleep ? `${lastSleep.duration_hours}h` : "—"} delay={160} />
            <Ring
              pct={sScore !== null ? sScore / 100 : 0}
              color={sScoreColor}
              icon="⭐" label="Calidad"
              value={sScore !== null ? `${sScore}` : "—"} delay={240} />
          </div>
        </div>

        {/* ── CHARTS ── */}
        {(activity.length > 0 || heartRate.length > 0 || sleep.length > 0 || weekly.length > 0) && (
          <div className="space-y-3 animate-fade-up" style={{ animationDelay: "400ms" }}>
            <p className="text-[9px] uppercase tracking-[0.25em] font-semibold" style={{ color: "var(--text-muted)" }}>
              Tendencia 7 días
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activity.length  > 0 && <StepsChart data={activity} goalLine={STEP_GOAL} />}
              {heartRate.length > 0 && <HeartRateChart data={heartRate} />}
              {sleep.length     > 0 && <SleepChart data={sleep} />}
              {weekly.length    > 0 && <VolumeChart data={weekly} />}
            </div>
          </div>
        )}

      </main>
    </AppShell>
  );
}
