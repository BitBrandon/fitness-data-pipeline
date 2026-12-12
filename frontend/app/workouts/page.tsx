"use client";
import { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { api, WorkoutRow, WeeklyRow, PrRow, ExSummaryRow } from "@/lib/api";
import AppShell from "@/components/AppShell";
import { VolumeChart, ExerciseProgressChart } from "@/components/Charts";
import LoadingScreen from "@/components/LoadingScreen";
import { useTheme } from "@/lib/theme";
import {
  ActiveWorkout, Routine, SessionDetail, SessionSummary, clock, describeSet, flushPending, loadActive, newWorkout,
  pendingCount, routineFromSession, saveActive, trainingApi, workoutFromRoutine, workoutFromSession,
} from "@/lib/training";
import { toast } from "sonner";
import ExtraActivitySheet from "@/components/training/ExtraActivitySheet";
import { Extra, extraApi } from "@/lib/extra";

// ── date helpers ──────────────────────────────────────────────────────────────
const MONTHS: Record<string, number> = {
  Jan:0, Feb:1, Mar:2, Apr:3, May:4, Jun:5,
  Jul:6, Aug:7, Sep:8, Oct:9, Nov:10, Dec:11
};
function parseLegacyDate(s: string): number {
  const m = s.match(/^(\d+)\s+(\w+)\s+(\d+),\s+(\d+):(\d+)/);
  if (!m) return 0;
  return new Date(+m[3], MONTHS[m[2]] ?? 0, +m[1], +m[4], +m[5]).getTime();
}
function shortDate(s: string): string {
  const m = s.match(/^(\d+)\s+(\w+)/);
  return m ? `${m[1]} ${m[2]}` : s;
}

// ── session builder ───────────────────────────────────────────────────────────
type SessionExercise = { name: string; sets: number; maxWeight: number; totalVolume: number };
type Session = {
  id: string; workout: string; date: string; ts: number;
  totalVolume: number; totalSets: number;
  exercises: SessionExercise[];
  rows: WorkoutRow[];
};

function buildSessions(rows: WorkoutRow[]): Session[] {
  const map = new Map<string, WorkoutRow[]>();
  for (const r of rows) {
    const key = `${r.workout}|||${r.date}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(r);
  }
  return Array.from(map.entries()).map(([key, sets]) => {
    const sep = key.indexOf("|||");
    const workout = key.slice(0, sep);
    const date    = key.slice(sep + 3);
    const exMap = new Map<string, WorkoutRow[]>();
    for (const s of sets) {
      if (!exMap.has(s.exercise)) exMap.set(s.exercise, []);
      exMap.get(s.exercise)!.push(s);
    }
    const exercises: SessionExercise[] = Array.from(exMap.entries()).map(([name, exSets]) => ({
      name, sets: exSets.length,
      maxWeight:   Math.max(...exSets.map(s => s.weight)),
      totalVolume: exSets.reduce((t, s) => t + s.volume, 0),
    }));
    return {
      id: key, workout, date, ts: parseLegacyDate(date),
      totalVolume: sets.reduce((t, s) => t + s.volume, 0),
      totalSets: sets.length, exercises, rows: sets,
    };
  }).sort((a, b) => b.ts - a.ts);
}

// ── progression builder ───────────────────────────────────────────────────────
function buildProgression(rows: WorkoutRow[], exercise: string) {
  const byDate = new Map<string, { maxWeight: number; volume: number; ts: number }>();
  for (const r of rows.filter(r => r.exercise === exercise)) {
    const existing = byDate.get(r.date);
    const vol = (existing?.volume ?? 0) + r.volume;
    const max = Math.max(existing?.maxWeight ?? 0, r.weight);
    byDate.set(r.date, { maxWeight: max, volume: vol, ts: parseLegacyDate(r.date) });
  }
  return Array.from(byDate.entries())
    .map(([date, v]) => ({ date: shortDate(date), maxWeight: v.maxWeight, volume: v.volume, ts: v.ts }))
    .sort((a, b) => a.ts - b.ts);
}

// ── tab types ─────────────────────────────────────────────────────────────────
type Tab = "rutinas" | "records" | "sesiones" | "progresion";

// ══════════════════════════════════════════════════════════════════════════════
export default function WorkoutsPage() {
  const router = useRouter();
  const { accents } = useTheme();
  const [workouts,  setWorkouts]  = useState<WorkoutRow[]>([]);
  const [weekly,    setWeekly]    = useState<WeeklyRow[]>([]);
  const [prs,       setPrs]       = useState<PrRow[]>([]);
  const [summary,   setSummary]   = useState<ExSummaryRow[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [extras, setExtras] = useState<Extra[]>([]);
  const [extraOpen, setExtraOpen] = useState(false);
  const loadExtras = useCallback(() => extraApi.list(30).then(setExtras).catch(() => {}), []);
  useEffect(() => { loadExtras(); }, [loadExtras]);
  const [tab,       setTab]       = useState<Tab>("rutinas");
  const [expanded,  setExpanded]  = useState<Set<string>>(new Set());
  const [selExercise, setSelExercise] = useState<string>("");
  const [active,    setActive]    = useState<ActiveWorkout | null>(null);
  const [pending,   setPending]   = useState(0);
  const [now,       setNow]       = useState(() => Date.now());
  const [routines,  setRoutines]  = useState<Routine[] | null>(null);
  const [history,   setHistory]   = useState<SessionSummary[]>([]);
  const [moreHistory, setMoreHistory] = useState(false);
  const [details,   setDetails]   = useState<Record<string, SessionDetail>>({});
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  // Gold medal uses theme accent; silver/bronze stay as fixed metal colors
  const MEDAL = [accents.hl, "#C0C0C0", "#CD7F32"];

  const PAGE = 20;
  const loadTraining = useCallback(async () => {
    try {
      const [r, h] = await Promise.all([trainingApi.routines(), trainingApi.sessions(PAGE, 0)]);
      setRoutines(r); setHistory(h); setMoreHistory(h.length === PAGE); setDetails({});
    } catch { setRoutines(r => r ?? []); }
  }, []);

  const load = useCallback(async () => {
    loadTraining();
    try {
      const [w, wk, p, s] = await Promise.all([
        api.workouts(), api.weeklyVolume(), api.prs(), api.exerciseSummary(),
      ]);
      setWorkouts(w);
      setWeekly(wk.sort((a, b) => a.week.localeCompare(b.week)));
      setPrs(p.sort((a, b) => b.pr_weight - a.pr_weight));
      setSummary(s.sort((a, b) => b.total_volume - a.total_volume));
    } catch { router.replace("/login"); }
    finally { setLoading(false); }
  }, [router]);

  useEffect(() => {
    setActive(loadActive());
    setPending(pendingCount());
    // Workouts finished without connection are sent first, then the page loads with them
    flushPending().then(sent => { setPending(pendingCount()); return sent; }).finally(load);
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [load]);

  function startWorkout() {
    if (!active) saveActive(newWorkout());
    router.push("/workouts/entrenar");
  }

  function startRoutine(r: Routine) {
    if (active) { toast.warning("Ya tienes un entreno en curso", { description: "Termínalo o descártalo antes de empezar otro." }); return; }
    saveActive(workoutFromRoutine(r));
    router.push("/workouts/entrenar");
  }

  async function detail(id: string): Promise<SessionDetail> {
    if (details[id]) return details[id];
    const d = await trainingApi.session(id);
    setDetails(prev => ({ ...prev, [id]: d }));
    return d;
  }

  async function toggleHistory(id: string) {
    toggleSession(id);
    if (!details[id]) detail(id).catch(() => toast.error("No se pudo cargar el entreno", { description: "¿Hay conexión?" }));
  }

  async function editSession(id: string) {
    if (active) { toast.warning("Ya tienes un entreno abierto", { description: "Termínalo o descártalo antes de editar otro." }); return; }
    try { saveActive(workoutFromSession(await detail(id))); router.push("/workouts/entrenar"); }
    catch { toast.error("No se pudo abrir el entreno", { description: "¿Hay conexión?" }); }
  }

  async function saveAsRoutine(id: string) {
    try {
      const d = await detail(id);
      await trainingApi.createRoutine(routineFromSession(d));
      toast.success(`Guardado como rutina «${d.title}»`);
      setRoutines(await trainingApi.routines());
      setTab("rutinas");
    } catch { toast.error("No se pudo crear la rutina", { description: "¿Hay conexión?" }); }
  }

  async function deleteSession(id: string) {
    try { await trainingApi.deleteSession(id); setConfirmDel(null); toast.success("Entreno borrado"); await load(); }
    catch { toast.error("No se pudo borrar", { description: "¿Hay conexión?" }); }
  }

  async function loadMoreHistory() {
    const more = await trainingApi.sessions(PAGE, history.length).catch(() => []);
    setHistory(h => [...h, ...more]); setMoreHistory(more.length === PAGE);
  }

  const sessions   = useMemo(() => buildSessions(workouts), [workouts]);
  const exercises  = useMemo(() => [...new Set(workouts.map(r => r.exercise))].sort(), [workouts]);

  useEffect(() => {
    if (!selExercise && exercises.length > 0) setSelExercise(exercises[0]);
  }, [exercises, selExercise]);

  const progression = useMemo(
    () => selExercise ? buildProgression(workouts, selExercise) : [],
    [workouts, selExercise]
  );

  if (loading) return <LoadingScreen color={accents.hl} />;

  const totalVolume  = workouts.reduce((s, w) => s + w.volume, 0);
  const totalSets    = workouts.length;
  const totalSess    = sessions.length;
  const totalEx      = exercises.length;

  const toggleSession = (id: string) =>
    setExpanded(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const TABS: { key: Tab; label: string }[] = [
    { key: "rutinas",    label: "Rutinas" },
    { key: "records",    label: "Records" },
    { key: "sesiones",   label: "Sesiones" },
    { key: "progresion", label: "Progresión" },
  ];

  return (
    <AppShell>
      <main className="max-w-2xl mx-auto px-4 py-5 space-y-4">

        {/* header */}
        <div className="animate-fade-up">
          <p className="text-[9px] tracking-[0.3em] font-semibold uppercase" style={{ color: accents.hl }}>Registro</p>
          <div className="flex items-center justify-between mt-0.5">
            <h1 className="text-xl font-black" style={{ color: "var(--text-primary)" }}>Entrenamientos</h1>
            <span className="text-xs" style={{ color: "var(--text-muted)" }}>{totalSess} sesiones</span>
          </div>
        </div>

        {/* start / continue a workout */}
        <button onClick={startWorkout}
          className="w-full rounded-2xl p-4 flex items-center justify-between text-left animate-fade-up transition-all hover:scale-[1.01]"
          style={{ background: `linear-gradient(135deg,${accents.main},${accents.main}CC)`, boxShadow: "0 0 16px var(--c-glow)" }}>
          <div>
            <p className="text-base font-black text-white">
              {active ? (active.editing ? "Continuar editando" : "Continuar entrenamiento") : "Empezar entrenamiento"}
            </p>
            <p className="text-xs text-white/80">
              {active
                ? (active.editing ? active.title : `${active.title} · ${clock((now - new Date(active.started_at).getTime()) / 1000)}`)
                : "Entreno vacío: añade ejercicios sobre la marcha"}
            </p>
          </div>
          <span className="text-2xl text-white">{active ? "▶" : "+"}</span>
        </button>
        {/* exercise the watch does not see */}
        <div className="rounded-2xl p-4 space-y-2" style={{ background: "var(--surface)", border: "1px solid var(--border-col)" }}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-black" style={{ color: "var(--text-primary)" }}>Ejercicio sin reloj</p>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>Saco de boxeo, flexiones, lo que no cuenta el reloj</p>
            </div>
            <button onClick={() => setExtraOpen(true)} className="px-3 py-2 rounded-xl text-sm font-bold shrink-0" style={{ background: accents.main, color: "#fff" }}>+ Añadir</button>
          </div>
          {extras.slice(0, 4).map(e => (
            <div key={e.entry_id} className="flex items-center gap-2 text-sm py-1" style={{ borderTop: "1px solid var(--border-col)", color: "var(--text-primary)" }}>
              <span className="flex-1 min-w-0 truncate">{e.title} <span className="text-xs" style={{ color: "var(--text-muted)" }}>· {new Date(`${e.date}T12:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}</span></span>
              <b className="tabular-nums" style={{ color: accents.hl }}>{e.kcal} kcal</b>
              <button onClick={() => extraApi.remove(e.entry_id).then(loadExtras)} aria-label="Borrar" className="text-lg leading-none" style={{ color: "var(--text-muted)" }}>×</button>
            </div>
          ))}
        </div>
        {extraOpen && <ExtraActivitySheet onClose={() => setExtraOpen(false)} onSaved={loadExtras} />}
        {pending > 0 && (
          <p className="text-xs text-center" style={{ color: accents.hl2 }}>
            {pending} entreno(s) guardados en el móvil, pendientes de enviar. Se reintentará al volver con conexión.
          </p>
        )}

        {/* stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Sesiones",     value: totalSess,                               color: accents.hl,    delay: 50  },
            { label: "Ejercicios",   value: totalEx,                                 color: accents.main,  delay: 100 },
            { label: "Series",       value: totalSets.toLocaleString(),              color: accents.light, delay: 150 },
            { label: "Volumen total",value: `${Math.round(totalVolume/1000)}k kg`,   color: accents.hl2,   delay: 200 },
          ].map(s => (
            <div key={s.label} className="scan-on-mount rounded-2xl lift p-4 animate-fade-up"
              style={{ background: "var(--surface)", border: "1px solid var(--border-col)", animationDelay: `${s.delay}ms` }}>
              <p className="text-[9px] uppercase tracking-widest mb-1" style={{ color: "var(--text-muted)" }}>{s.label}</p>
              <p className="text-xl font-black leading-none" style={{ color: s.color }}>{s.value}</p>
            </div>
          ))}
        </div>

        {/* volume chart */}
        {weekly.length > 0 && (
          <div className="animate-fade-up" style={{ animationDelay: "220ms" }}>
            <VolumeChart data={weekly} />
          </div>
        )}

        {/* tabs */}
        <div className="animate-fade-up" style={{ animationDelay: "260ms" }}>
          <div className="flex gap-2 mb-4 overflow-x-auto">
            {TABS.map(t => (
              <button key={t.key} onClick={() => setTab(t.key)}
                className="px-4 py-2 rounded-xl text-xs font-bold transition-all"
                style={tab === t.key
                  ? { background: `linear-gradient(135deg,${accents.main},${accents.main}CC)`, color: "#fff", boxShadow: "0 0 12px var(--c-glow)" }
                  : { background: "var(--surface)", color: "var(--text-muted)", border: "1px solid var(--border-col)" }
                }>
                {t.label}
              </button>
            ))}
          </div>

          {/* ── RUTINAS tab ── */}
          {tab === "rutinas" && (
            <div className="space-y-3">
              {routines === null && <p className="text-sm text-center py-6" style={{ color: "var(--text-muted)" }}>Cargando…</p>}
              {routines?.length === 0 && (
                <p className="text-sm text-center py-4" style={{ color: "var(--text-muted)" }}>
                  Aún no tienes rutinas. Crea una, o guarda un entreno de Sesiones como rutina.
                </p>
              )}
              {routines?.map(r => (
                <div key={r.routine_id} className="rounded-2xl lift p-4 space-y-3"
                  style={{ background: "var(--surface)", border: "1px solid var(--border-col)" }}>
                  <div>
                    <p className="text-sm font-black" style={{ color: "var(--text-primary)" }}>{r.name}</p>
                    <p className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                      {r.exercises.map(e => `${e.sets.length}× ${e.name}`).join(" · ")}
                    </p>
                    {r.notes && <p className="text-[11px] mt-1 italic" style={{ color: "var(--text-muted)" }}>{r.notes}</p>}
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => startRoutine(r)} className="flex-1 py-2.5 rounded-xl text-sm font-black"
                      style={{ background: accents.main, color: "#fff" }}>Empezar</button>
                    <button onClick={() => router.push(`/workouts/rutinas/${r.routine_id}`)}
                      className="px-4 py-2.5 rounded-xl text-sm font-bold"
                      style={{ background: "var(--surface-2)", color: "var(--text-muted)" }}>Editar</button>
                  </div>
                </div>
              ))}
              <button onClick={() => router.push("/workouts/rutinas/nueva")}
                className="w-full py-3.5 rounded-2xl text-sm font-black"
                style={{ background: "var(--surface)", color: accents.hl, border: `1px dashed ${accents.hl}66` }}>
                + Nueva rutina
              </button>
            </div>
          )}

          {/* ── RECORDS tab ── */}
          {tab === "records" && (
            <div className="space-y-3">
              {prs.length === 0 ? (
                <p className="text-sm text-center py-8" style={{ color: "var(--text-muted)" }}>Sin records aún</p>
              ) : prs.map((pr, i) => (
                <div key={pr.exercise}
                  className="rounded-2xl px-4 py-3.5 flex items-center justify-between transition-all hover:scale-[1.01]"
                  style={{
                    background: "var(--surface)",
                    border: `1px solid ${i < 3 ? MEDAL[i] + "40" : "var(--border-col)"}`,
                    boxShadow: i < 3 ? `0 0 12px ${MEDAL[i]}18` : "none",
                  }}>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-black w-5 text-center"
                      style={{ color: i < 3 ? MEDAL[i] : "var(--text-muted)" }}>
                      {i < 3 ? ["🥇","🥈","🥉"][i] : `${i+1}`}
                    </span>
                    <div>
                      <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{pr.exercise}</p>
                      {(() => {
                        const ex = summary.find(s => s.exercise === pr.exercise);
                        return ex ? (
                          <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                            {ex.total_sets} series · {Math.round(ex.total_volume / 1000)}k kg vol
                          </p>
                        ) : null;
                      })()}
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-black" style={{ color: i < 3 ? MEDAL[i] : "var(--text-primary)" }}>
                      {pr.pr_weight} <span className="text-xs font-normal" style={{ color: "var(--text-muted)" }}>kg</span>
                    </p>
                    <p className="text-[9px]" style={{ color: "var(--text-muted)" }}>{shortDate(pr.date)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ── SESIONES tab ── */}
          {tab === "sesiones" && (
            <div className="space-y-3">
              {history.length === 0 && (
                <p className="text-sm text-center py-8" style={{ color: "var(--text-muted)" }}>Sin entrenos aún</p>
              )}
              {history.map(sess => {
                const open = expanded.has(sess.session_id);
                const d = details[sess.session_id];
                const when = new Date(sess.started_at).toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
                return (
                  <div key={sess.session_id} className="rounded-2xl overflow-hidden transition-all"
                    style={{ background: "var(--surface)", border: "1px solid var(--border-col)" }}>
                    <button className="w-full px-5 py-4 flex items-center justify-between text-left"
                      onClick={() => toggleHistory(sess.session_id)}>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold truncate" style={{ color: "var(--text-primary)" }}>{sess.title}</p>
                        <p className="text-[10px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                          {when}{sess.duration_min != null && ` · ${sess.duration_min} min`} · {sess.exercises.length} ejercicios · {sess.total_sets} series
                        </p>
                      </div>
                      <div className="text-right ml-4 flex-shrink-0">
                        <p className="text-sm font-black" style={{ color: accents.hl }}>{(sess.total_volume / 1000).toFixed(1)}k <span className="text-[10px] font-normal" style={{ color: "var(--text-muted)" }}>kg</span></p>
                        <p className="text-[10px] mt-0.5" style={{ color: "var(--text-muted)" }}>{open ? "▲" : "▼"}</p>
                      </div>
                    </button>

                    {open && (
                      <div style={{ borderTop: "1px solid var(--border-col)" }}>
                        {!d && <p className="px-5 py-3 text-xs" style={{ color: "var(--text-muted)" }}>Cargando…</p>}
                        {d?.exercises.map((ex, i) => (
                          <div key={i} className="px-5 py-3" style={{ borderBottom: "1px solid var(--border-col)" }}>
                            <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{ex.name}</p>
                            <p className="text-[11px] mt-0.5 leading-relaxed" style={{ color: "var(--text-muted)" }}>
                              {ex.sets.map((x, j) => (
                                <span key={j} className="inline-block mr-3">
                                  {x.set_type === "warmup" ? "C" : x.set_type === "drop" ? "D" : x.set_type === "failure" ? "F" : j + 1}: {describeSet(ex.kind, x)}
                                </span>
                              ))}
                            </p>
                          </div>
                        ))}
                        {d && (
                          <div className="px-5 py-3 flex flex-wrap gap-2 text-xs">
                            <button onClick={() => editSession(sess.session_id)} className="px-3 py-2 rounded-xl font-bold"
                              style={{ background: "var(--surface-2)", color: "var(--text-primary)" }}>Editar</button>
                            <button onClick={() => saveAsRoutine(sess.session_id)} className="px-3 py-2 rounded-xl font-bold"
                              style={{ background: "var(--surface-2)", color: "var(--text-primary)" }}>Guardar como rutina</button>
                            {confirmDel === sess.session_id ? (
                              <>
                                <button onClick={() => deleteSession(sess.session_id)} className="px-3 py-2 rounded-xl font-black"
                                  style={{ background: accents.hl2, color: "#fff" }}>Sí, borrar</button>
                                <button onClick={() => setConfirmDel(null)} className="px-3 py-2 rounded-xl"
                                  style={{ color: "var(--text-muted)" }}>No</button>
                              </>
                            ) : (
                              <button onClick={() => setConfirmDel(sess.session_id)} className="px-3 py-2 rounded-xl font-bold"
                                style={{ background: "var(--surface-2)", color: accents.hl2 }}>Borrar</button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              {moreHistory && (
                <button onClick={loadMoreHistory} className="w-full py-3 text-xs font-bold" style={{ color: "var(--text-muted)" }}>
                  Ver más
                </button>
              )}
            </div>
          )}

          {/* ── PROGRESIÓN tab ── */}
          {tab === "progresion" && (
            <div className="space-y-4">
              {/* exercise selector */}
              <div>
                <p className="text-[9px] uppercase tracking-widest mb-2" style={{ color: "var(--text-muted)" }}>Selecciona ejercicio</p>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
                  {exercises.map(ex => (
                    <button key={ex} onClick={() => setSelExercise(ex)}
                      className="text-xs px-3 py-1.5 rounded-xl transition-all font-medium"
                      style={selExercise === ex
                        ? { background: accents.main, color: "#fff", boxShadow: "0 0 8px var(--c-glow)" }
                        : { background: "var(--surface)", color: "var(--text-muted)", border: "1px solid var(--border-col)" }
                      }>
                      {ex}
                    </button>
                  ))}
                </div>
              </div>

              {/* progression chart */}
              {selExercise && progression.length > 0 && (
                <>
                  <ExerciseProgressChart data={progression} exercise={selExercise} />

                  {/* exercise stats */}
                  {(() => {
                    const ex   = summary.find(s => s.exercise === selExercise);
                    const pr   = prs.find(p => p.exercise === selExercise);
                    const first = progression[0];
                    const last  = progression[progression.length - 1];
                    const gain  = first && last && first.maxWeight > 0
                      ? Math.round(((last.maxWeight - first.maxWeight) / first.maxWeight) * 100) : 0;
                    return (
                      <div className="grid grid-cols-3 gap-3">
                        {[
                          { label: "PR actual",    value: `${pr?.pr_weight ?? last?.maxWeight ?? 0} kg`, color: accents.hl },
                          { label: "Series total", value: ex?.total_sets.toLocaleString() ?? "—",        color: accents.main },
                          { label: "Progreso",     value: `${gain >= 0 ? "+" : ""}${gain}%`,             color: gain >= 0 ? "#00C950" : accents.hl2 },
                        ].map(s => (
                          <div key={s.label} className="rounded-2xl p-3"
                            style={{ background: "var(--surface)", border: "1px solid var(--border-col)" }}>
                            <p className="text-[9px] uppercase tracking-widest mb-0.5" style={{ color: "var(--text-muted)" }}>{s.label}</p>
                            <p className="text-lg font-black" style={{ color: s.color }}>{s.value}</p>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </>
              )}

              {selExercise && progression.length === 0 && (
                <p className="text-sm text-center py-8" style={{ color: "var(--text-muted)" }}>Sin datos para este ejercicio</p>
              )}
            </div>
          )}
        </div>

      </main>
    </AppShell>
  );
}
