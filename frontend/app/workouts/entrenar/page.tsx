"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AppShell from "@/components/AppShell";
import LoadingScreen from "@/components/LoadingScreen";
import ExercisePicker from "@/components/training/ExercisePicker";
import { api, PrRow } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import {
  ActiveExercise, ActiveSet, ActiveWorkout, Catalog, DEFAULT_REST_S, Exercise, LastTime, SET_TYPE_LABEL,
  SetType, clearActive, clock, describeSet, inputsToValues, loadActive, newId, newSet, newWorkout,
  queuePending, saveActive, timeUnit, toPayload, trainingApi, ValidationError, valuesToInputs,
} from "@/lib/training";
import { toast } from "sonner";

type Summary = {
  title: string; seconds: number; exercises: number; sets: number; volume: number;
  records: { name: string; weight: number; previous: number }[];
  queued: boolean;
};

const SET_TYPES: SetType[] = ["normal", "warmup", "drop", "failure"];
const TYPE_LETTER: Record<SetType, string> = { normal: "", warmup: "C", drop: "D", failure: "F" };

export default function TrainPage() {
  const router = useRouter();
  const { accents } = useTheme();
  const [workout, setWorkout] = useState<ActiveWorkout | null>(null);
  const [ready, setReady] = useState(false);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [last, setLast] = useState<LastTime>({});
  const [prs, setPrs] = useState<PrRow[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [picker, setPicker] = useState(false);
  const [editingSet, setEditingSet] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"finish" | "discard" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<Summary | null>(null);
  const restDoneRef = useRef<number | null>(null);

  // Load the workout in progress (client only) + catalog, last time and records
  useEffect(() => {
    const w = loadActive();
    setWorkout(w);
    setReady(true);
    trainingApi.catalog().then(setCatalog).catch(() => setError("No se pudo cargar el catálogo. ¿Hay conexión?"));
    api.prs().then(setPrs).catch(() => {});
    if (w?.exercises.length) {
      trainingApi.lastTime([...new Set(w.exercises.map(e => e.exercise_id))]).then(setLast).catch(() => {});
    }
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Every change is saved on the phone straight away
  const update = useCallback((fn: (w: ActiveWorkout) => ActiveWorkout) => {
    setWorkout(prev => {
      if (!prev) return prev;
      const next = fn(prev);
      saveActive(next);
      return next;
    });
  }, []);

  const restLeft = workout?.rest_until ? Math.ceil((workout.rest_until - now) / 1000) : 0;
  useEffect(() => {
    if (!workout?.rest_until) return;
    if (restLeft <= 0 && restDoneRef.current !== workout.rest_until) {
      restDoneRef.current = workout.rest_until;
      if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.([200, 100, 200]);
      update(w => ({ ...w, rest_until: null }));
    }
  }, [restLeft, workout?.rest_until, update]);

  const prByName = useMemo(() => new Map(prs.map(p => [p.exercise, p.pr_weight])), [prs]);

  if (!ready) return <LoadingScreen color={accents.hl} />;

  // ── no workout in progress ────────────────────────────────────────────────
  if (summary) return <AppShell><FinishSummary s={summary} onBack={() => router.push("/workouts")} /></AppShell>;
  if (!workout) {
    return (
      <AppShell>
        <main className="max-w-2xl mx-auto px-4 py-10 text-center space-y-4">
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>No hay ningún entreno en curso.</p>
          <button onClick={() => { const w = newWorkout(); saveActive(w); setWorkout(w); }}
            className="px-6 py-3 rounded-2xl text-sm font-black" style={{ background: accents.main, color: "#fff" }}>
            Empezar entreno vacío
          </button>
          <div><button onClick={() => router.push("/workouts")} className="text-xs" style={{ color: "var(--text-muted)" }}>Volver a entrenos</button></div>
        </main>
      </AppShell>
    );
  }

  const elapsed = (now - new Date(workout.started_at).getTime()) / 1000;
  const doneSets = workout.exercises.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0);
  const volume = workout.exercises.reduce((v, e) => v + e.sets.filter(s => s.done).reduce((t, s) => {
    const x = inputsToValues(e.kind, s);
    return t + (x.weight ?? 0) * (x.reps ?? 0);
  }, 0), 0);

  // ── actions ────────────────────────────────────────────────────────────────
  function addExercise(e: Exercise) {
    setPicker(false);
    const prev = last[e.id];
    const count = prev ? Math.min(Math.max(prev.sets.length, 1), 8) : 1;
    const rest = e.kind === "cardio" ? 0 : e.kind === "duration" ? 60 : DEFAULT_REST_S;
    update(w => ({
      ...w,
      exercises: [...w.exercises, {
        key: newId(), exercise_id: e.id, name: e.name, kind: e.kind, rest_s: rest,
        sets: Array.from({ length: count }, () => newSet()),
      }],
    }));
    if (!prev) trainingApi.lastTime([e.id]).then(l => setLast(old => ({ ...old, ...l }))).catch(() => {});
  }

  const setField = (exKey: string, setKey: string, patch: Partial<ActiveSet>) =>
    update(w => ({
      ...w, exercises: w.exercises.map(ex => ex.key !== exKey ? ex : {
        ...ex, sets: ex.sets.map(s => s.key === setKey ? { ...s, ...patch } : s),
      }),
    }));

  const changeExercise = (exKey: string, fn: (ex: ActiveExercise) => ActiveExercise | null) =>
    update(w => ({
      ...w, exercises: w.exercises.map(ex => ex.key === exKey ? fn(ex) : ex).filter(Boolean) as ActiveExercise[],
    }));

  /** What to suggest for a set: the routine's plan, else the set above, else the same set last time. */
  function suggestion(ex: ActiveExercise, index: number) {
    const target = ex.sets[index]?.target;
    if (target && Object.values(inputsToValues(ex.kind, target)).some(v => v != null)) return target;
    const above = ex.sets[index - 1];
    if (above && Object.values(inputsToValues(ex.kind, above)).some(v => v != null)) {
      return { weight: above.weight, reps: above.reps, duration: above.duration, distance: above.distance };
    }
    const prev = last[ex.exercise_id]?.sets;
    return valuesToInputs(ex.kind, prev?.[index] ?? prev?.[prev.length - 1]);
  }

  function toggleDone(ex: ActiveExercise, index: number) {
    const s = ex.sets[index];
    if (s.done) { setField(ex.key, s.key, { done: false }); return; }
    // Empty boxes take the suggested values (like tapping ✓ in Hevy)
    const hint = suggestion(ex, index);
    const filled = {
      weight: s.weight || hint.weight, reps: s.reps || hint.reps,
      duration: s.duration || hint.duration, distance: s.distance || hint.distance,
    };
    if (!Object.values(inputsToValues(ex.kind, filled)).some(v => v != null)) return;
    const rest = ex.rest_s > 0 && !workout?.editing;
    update(w => ({
      ...w,
      rest_until: rest ? Date.now() + ex.rest_s * 1000 : w.rest_until,
      rest_total: rest ? ex.rest_s : w.rest_total,
      exercises: w.exercises.map(e => e.key !== ex.key ? e : {
        ...e, sets: e.sets.map(x => x.key === s.key ? { ...x, ...filled, done: true } : x),
      }),
    }));
  }

  async function finish() {
    if (!workout) return;
    const ended = new Date();
    const payload = toPayload(workout, ended);
    setSaving(true); setError("");
    let queued = false;
    try {
      await trainingApi.saveSession(workout.session_id, payload);
    } catch (e) {
      if (e instanceof ValidationError) { setError(e.message); setSaving(false); return; }
      if (workout.editing) { setError("No se pudo guardar. ¿Hay conexión?"); setSaving(false); return; }
      queuePending(workout.session_id, payload);  // no connection: send it later
      queued = true;
    }
    if (workout.editing) { clearActive(); toast.success("Cambios guardados"); router.push("/workouts"); return; }
    const records: Summary["records"] = [];
    for (const ex of workout.exercises) {
      if (ex.kind !== "weight_reps") continue;
      const best = Math.max(0, ...ex.sets.filter(s => s.done).map(s => inputsToValues(ex.kind, s).weight ?? 0));
      const previous = prByName.get(ex.name) ?? 0;
      if (best > previous && best > 0) records.push({ name: ex.name, weight: best, previous });
    }
    setSummary({
      title: workout.title, seconds: (ended.getTime() - new Date(workout.started_at).getTime()) / 1000,
      exercises: payload.exercises.length, sets: doneSets, volume, records, queued,
    });
    clearActive();
    setWorkout(null);
    setSaving(false);
    setConfirm(null);
  }

  function discard() {
    clearActive();
    router.push("/workouts");
  }

  const editing = !!workout.editing;

  // ── UI ─────────────────────────────────────────────────────────────────────
  const card = { background: "var(--surface)", border: "1px solid var(--border-col)" };
  const inputStyle = { background: "var(--surface-2)", color: "var(--text-primary)", border: "1px solid var(--border-col)" };

  return (
    <AppShell>
      <main className="max-w-2xl mx-auto px-3 py-4 space-y-3 pb-40">

        {/* header */}
        <div className="sticky top-12 md:top-0 z-30 -mx-3 px-3 py-2 flex items-center gap-2"
          style={{ background: "var(--bg-solid)", borderBottom: "1px solid var(--border-col)" }}>
          <div className="flex-1 min-w-0">
            <input value={workout.title} onChange={e => update(w => ({ ...w, title: e.target.value }))}
              className="w-full bg-transparent text-lg font-black outline-none truncate" style={{ color: "var(--text-primary)" }} />
            <p className="text-xs tabular-nums" style={{ color: "var(--text-muted)" }}>
              {editing
                ? <span style={{ color: accents.hl }}>Editando · {new Date(workout.started_at).toLocaleString("es-ES", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                : <span style={{ color: accents.hl }}>{clock(elapsed)}</span>} · {doneSets} series · {Math.round(volume)} kg
            </p>
          </div>
          <button onClick={() => setConfirm("finish")} className="px-4 py-2.5 rounded-xl text-sm font-black"
            style={{ background: accents.main, color: "#fff" }}>{editing ? "Guardar" : "Terminar"}</button>
        </div>

        {error && <p className="text-sm text-center" style={{ color: accents.hl2 }}>{error}</p>}

        {workout.exercises.length === 0 && (
          <p className="text-sm text-center py-8" style={{ color: "var(--text-muted)" }}>
            Añade el primer ejercicio para empezar.
          </p>
        )}

        {workout.exercises.map((ex, exIndex) => {
          const prev = last[ex.exercise_id];
          let normalCount = 0;
          const cols = ex.kind === "weight_reps" || ex.kind === "cardio" ? "grid-cols-[2.2rem_1fr_4.2rem_4.2rem_2.6rem]"
            : "grid-cols-[2.2rem_1fr_5rem_2.6rem]";
          return (
            <section key={ex.key} className="rounded-2xl overflow-hidden" style={card}>
              <div className="px-3 pt-3 pb-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold" style={{ color: accents.hl }}>{ex.name}</p>
                  <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                    {ex.rest_s > 0 ? `Descanso ${clock(ex.rest_s)}` : "Sin descanso"}
                    {prev && ` · última vez ${new Date(prev.started_at).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}`}
                  </p>
                </div>
                <button onClick={() => setMenuFor(menuFor === ex.key ? null : ex.key)}
                  className="px-2 text-lg leading-none" style={{ color: "var(--text-muted)" }} aria-label="Opciones">⋯</button>
              </div>

              {menuFor === ex.key && (
                <div className="px-3 pb-3 flex flex-wrap gap-2 text-xs">
                  <span className="flex items-center gap-1 rounded-xl px-2 py-1" style={inputStyle}>
                    Descanso
                    <button className="px-2" onClick={() => changeExercise(ex.key, e => ({ ...e, rest_s: Math.max(0, e.rest_s - 15) }))}>−</button>
                    <span className="tabular-nums w-10 text-center">{clock(ex.rest_s)}</span>
                    <button className="px-2" onClick={() => changeExercise(ex.key, e => ({ ...e, rest_s: e.rest_s + 15 }))}>+</button>
                  </span>
                  {exIndex > 0 && <button className="rounded-xl px-3 py-1" style={inputStyle}
                    onClick={() => update(w => { const a = [...w.exercises]; [a[exIndex - 1], a[exIndex]] = [a[exIndex], a[exIndex - 1]]; return { ...w, exercises: a }; })}>↑ Subir</button>}
                  {exIndex < workout.exercises.length - 1 && <button className="rounded-xl px-3 py-1" style={inputStyle}
                    onClick={() => update(w => { const a = [...w.exercises]; [a[exIndex + 1], a[exIndex]] = [a[exIndex], a[exIndex + 1]]; return { ...w, exercises: a }; })}>↓ Bajar</button>}
                  <button className="rounded-xl px-3 py-1" style={{ ...inputStyle, color: accents.hl2 }}
                    onClick={() => { changeExercise(ex.key, () => null); setMenuFor(null); }}>Quitar ejercicio</button>
                </div>
              )}

              <div className={`grid ${cols} gap-1.5 px-3 pb-1 text-[10px] uppercase tracking-wider`} style={{ color: "var(--text-muted)" }}>
                <span>Serie</span><span>Anterior</span>
                {ex.kind === "weight_reps" && <><span className="text-center">kg</span><span className="text-center">Reps</span></>}
                {ex.kind === "reps" && <span className="text-center">Reps</span>}
                {ex.kind === "duration" && <span className="text-center">{timeUnit(ex.kind)}</span>}
                {ex.kind === "cardio" && <><span className="text-center">{timeUnit(ex.kind)}</span><span className="text-center">km</span></>}
                <span />
              </div>

              {ex.sets.map((s, i) => {
                if (s.set_type === "normal") normalCount++;
                const hint = suggestion(ex, i);
                const lastSet = prev?.sets[i];
                const box = (field: "weight" | "reps" | "duration" | "distance") => (
                  <input value={s[field]} placeholder={hint[field]} inputMode="decimal"
                    onChange={e => setField(ex.key, s.key, { [field]: e.target.value })}
                    className="w-full rounded-lg py-2 text-center text-base font-semibold outline-none tabular-nums"
                    style={{ ...inputStyle, ...(s.done ? { background: "transparent", borderColor: "transparent" } : {}) }} />
                );
                return (
                  <div key={s.key}>
                    <div className={`grid ${cols} gap-1.5 items-center px-3 py-1`}
                      style={s.done ? { background: "var(--c-active-bg)" } : undefined}>
                      <button onClick={() => setEditingSet(editingSet === s.key ? null : s.key)}
                        className="h-9 rounded-lg text-sm font-black"
                        style={{ color: s.set_type === "normal" ? "var(--text-primary)" : accents.hl2, background: "var(--surface-2)" }}>
                        {TYPE_LETTER[s.set_type] || normalCount}
                      </button>
                      <button className="text-left text-xs truncate" style={{ color: "var(--text-muted)" }}
                        onClick={() => lastSet && setField(ex.key, s.key, valuesToInputs(ex.kind, lastSet))}>
                        {lastSet ? describeSet(ex.kind, lastSet) : "—"}
                      </button>
                      {ex.kind === "weight_reps" && <>{box("weight")}{box("reps")}</>}
                      {ex.kind === "reps" && box("reps")}
                      {ex.kind === "duration" && box("duration")}
                      {ex.kind === "cardio" && <>{box("duration")}{box("distance")}</>}
                      <button onClick={() => toggleDone(ex, i)} aria-label="Serie hecha"
                        className="h-9 rounded-lg text-base font-black"
                        style={s.done ? { background: "#00C950", color: "#fff" } : { background: "var(--surface-2)", color: "var(--text-muted)" }}>
                        ✓
                      </button>
                    </div>
                    {editingSet === s.key && (
                      <div className="flex flex-wrap gap-1.5 px-3 py-2 text-xs">
                        {SET_TYPES.map(t => (
                          <button key={t} onClick={() => { setField(ex.key, s.key, { set_type: t }); setEditingSet(null); }}
                            className="rounded-lg px-2.5 py-1"
                            style={s.set_type === t ? { background: accents.main, color: "#fff" } : inputStyle}>
                            {SET_TYPE_LABEL[t]}
                          </button>
                        ))}
                        <button className="rounded-lg px-2.5 py-1" style={{ ...inputStyle, color: accents.hl2 }}
                          onClick={() => { changeExercise(ex.key, e => ({ ...e, sets: e.sets.filter(x => x.key !== s.key) })); setEditingSet(null); }}>
                          Eliminar serie
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              <button onClick={() => changeExercise(ex.key, e => ({ ...e, sets: [...e.sets, newSet()] }))}
                className="w-full py-2.5 mt-1 text-xs font-bold" style={{ color: "var(--text-muted)", borderTop: "1px solid var(--border-col)" }}>
                + Añadir serie
              </button>
            </section>
          );
        })}

        <button onClick={() => setPicker(true)} disabled={!catalog}
          className="w-full py-3.5 rounded-2xl text-sm font-black disabled:opacity-50"
          style={{ background: "var(--surface)", color: accents.hl, border: `1px dashed ${accents.hl}66` }}>
          + Añadir ejercicio
        </button>
        <button onClick={() => setConfirm("discard")} className="w-full py-3.5 rounded-2xl text-sm font-bold" style={{ color: "#FF3B30", background: "var(--surface)", border: "1px solid #FF3B3055" }}>
          {editing ? "Cancelar cambios" : "Descartar entreno"}
        </button>
      </main>

      {/* rest timer */}
      {workout.rest_until && restLeft > 0 && (
        <div className="fixed left-0 right-0 bottom-24 md:bottom-4 md:pl-56 z-40 px-3">
          <div className="max-w-2xl mx-auto rounded-2xl overflow-hidden shadow-lg" style={card}>
            <div className="h-1" style={{ background: accents.main, width: `${Math.min(100, (restLeft / Math.max(workout.rest_total, 1)) * 100)}%`, transition: "width 1s linear" }} />
            <div className="flex items-center gap-2 px-3 py-2.5">
              <span className="text-xs" style={{ color: "var(--text-muted)" }}>Descanso</span>
              <span className="text-xl font-black tabular-nums flex-1" style={{ color: "var(--text-primary)" }}>{clock(restLeft)}</span>
              {[-15, 15].map(d => (
                <button key={d} onClick={() => update(w => ({ ...w, rest_until: (w.rest_until ?? Date.now()) + d * 1000, rest_total: Math.max(1, w.rest_total + d) }))}
                  className="px-3 py-1.5 rounded-lg text-sm font-bold" style={inputStyle}>{d > 0 ? "+15" : "−15"}</button>
              ))}
              <button onClick={() => update(w => ({ ...w, rest_until: null }))}
                className="px-3 py-1.5 rounded-lg text-sm font-bold" style={{ background: accents.main, color: "#fff" }}>Saltar</button>
            </div>
          </div>
        </div>
      )}

      {picker && catalog && (
        <ExercisePicker catalog={catalog} onClose={() => setPicker(false)} onPick={addExercise}
          onCreated={e => setCatalog(c => c ? { ...c, exercises: [...c.exercises, e].sort((a, b) => a.name.localeCompare(b.name)) } : c)} />
      )}

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-6" style={{ background: "rgba(0,0,0,0.6)" }}
          onClick={() => !saving && setConfirm(null)}>
          <div className="w-full max-w-sm rounded-3xl p-5 space-y-4" style={card} onClick={e => e.stopPropagation()}>
            {confirm === "finish" ? (
              doneSets === 0 ? (
                <>
                  <p className="text-sm" style={{ color: "var(--text-primary)" }}>Todavía no has marcado ninguna serie con ✓.</p>
                  <button onClick={() => setConfirm(null)} className="w-full py-3 rounded-xl text-sm font-bold" style={{ background: accents.main, color: "#fff" }}>Seguir entrenando</button>
                </>
              ) : (
                <>
                  <p className="text-base font-black" style={{ color: "var(--text-primary)" }}>
                    {editing ? "¿Guardar los cambios?" : "¿Terminar el entreno?"}
                  </p>
                  <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                    {editing ? `${doneSets} series.` : `${doneSets} series en ${clock(elapsed)}.`} Las series sin marcar con ✓ no se guardan.
                  </p>
                  {error && <p className="text-sm" style={{ color: accents.hl2 }}>{error}</p>}
                  <div className="flex gap-2">
                    <button onClick={() => setConfirm(null)} disabled={saving} className="flex-1 py-3 rounded-xl text-sm font-bold" style={inputStyle}>Seguir</button>
                    <button onClick={finish} disabled={saving} className="flex-1 py-3 rounded-xl text-sm font-black disabled:opacity-60" style={{ background: accents.main, color: "#fff" }}>
                      {saving ? "Guardando…" : "Guardar"}
                    </button>
                  </div>
                </>
              )
            ) : (
              <>
                <p className="text-base font-black" style={{ color: "var(--text-primary)" }}>
                  {editing ? "¿Cancelar los cambios?" : "¿Descartar el entreno?"}
                </p>
                <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                  {editing ? "El entreno guardado se queda como estaba." : "Se borra todo lo apuntado y no se guarda nada."}
                </p>
                <div className="flex gap-2">
                  <button onClick={() => setConfirm(null)} className="flex-1 py-3 rounded-xl text-sm font-bold" style={inputStyle}>No</button>
                  <button onClick={discard} className="flex-1 py-3 rounded-xl text-sm font-black" style={{ background: accents.hl2, color: "#fff" }}>Descartar</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}

function FinishSummary({ s, onBack }: { s: Summary; onBack: () => void }) {
  const { accents } = useTheme();
  const stat = (label: string, value: string) => (
    <div className="rounded-2xl p-4" style={{ background: "var(--surface)", border: "1px solid var(--border-col)" }}>
      <p className="text-[9px] uppercase tracking-widest mb-1" style={{ color: "var(--text-muted)" }}>{label}</p>
      <p className="text-xl font-black" style={{ color: "var(--text-primary)" }}>{value}</p>
    </div>
  );
  return (
    <main className="max-w-2xl mx-auto px-4 py-6 space-y-4">
      <div className="text-center space-y-1">
        <p className="text-3xl">💪</p>
        <h1 className="text-xl font-black" style={{ color: "var(--text-primary)" }}>¡Entreno terminado!</h1>
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>{s.title}</p>
      </div>
      {s.queued && (
        <p className="text-sm text-center rounded-2xl p-3" style={{ background: "var(--surface)", color: accents.hl2 }}>
          No había conexión: queda guardado en el móvil y se enviará al abrir Entrenos con conexión.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        {stat("Duración", clock(s.seconds))}
        {stat("Ejercicios", String(s.exercises))}
        {stat("Series", String(s.sets))}
        {stat("Volumen", `${Math.round(s.volume).toLocaleString("es-ES")} kg`)}
      </div>
      {s.records.length > 0 && (
        <div className="rounded-2xl p-4 space-y-2" style={{ background: "var(--surface)", border: `1px solid ${accents.hl}55` }}>
          <p className="text-sm font-black" style={{ color: accents.hl }}>🏆 Récords nuevos</p>
          {s.records.map(r => (
            <p key={r.name} className="text-sm" style={{ color: "var(--text-primary)" }}>
              {r.name}: <b>{r.weight} kg</b>{r.previous > 0 && <span style={{ color: "var(--text-muted)" }}> (antes {r.previous} kg)</span>}
            </p>
          ))}
        </div>
      )}
      <button onClick={onBack} className="w-full py-3.5 rounded-2xl text-sm font-black" style={{ background: accents.main, color: "#fff" }}>
        Volver a entrenos
      </button>
    </main>
  );
}
