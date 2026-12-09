"use client";
// Routine (template) editor. /workouts/rutinas/nueva creates one; /workouts/rutinas/<id> edits it.
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import AppShell from "@/components/AppShell";
import LoadingScreen from "@/components/LoadingScreen";
import ExercisePicker from "@/components/training/ExercisePicker";
import { useTheme } from "@/lib/theme";
import {
  Catalog, Exercise, Kind, RoutinePayload, clock, defaultRest, inputsToValues, newId, timeUnit,
  trainingApi, ValidationError, valuesToInputs,
} from "@/lib/training";
import { toast } from "sonner";

type PlanSet = { key: string; weight: string; reps: string; duration: string; distance: string };
type Block = { key: string; exercise_id: string; name: string; kind: Kind; rest_s: number; sets: PlanSet[] };

const emptySet = (prev?: PlanSet): PlanSet => ({
  key: newId(), weight: prev?.weight ?? "", reps: prev?.reps ?? "",
  duration: prev?.duration ?? "", distance: prev?.distance ?? "",
});

export default function RoutineEditor() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const isNew = params.id === "nueva";
  const { accents } = useTheme();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [position, setPosition] = useState(0);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [loading, setLoading] = useState(true);
  const [picker, setPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [cat, routines] = await Promise.all([trainingApi.catalog(), isNew ? Promise.resolve([]) : trainingApi.routines()]);
        setCatalog(cat);
        if (!isNew) {
          const r = routines.find(x => x.routine_id === params.id);
          if (!r) { setError("Esta rutina ya no existe."); return; }
          setName(r.name); setNotes(r.notes ?? ""); setPosition(r.position);
          setBlocks(r.exercises.map(b => ({
            key: newId(), exercise_id: b.exercise_id, name: b.name, kind: b.kind,
            rest_s: b.rest_s ?? defaultRest(b.kind),
            sets: b.sets.map(v => ({ key: newId(), ...valuesToInputs(b.kind, v) })),
          })));
        }
      } catch { setError("No se pudo cargar. ¿Hay conexión?"); }
      finally { setLoading(false); }
    })();
  }, [isNew, params.id]);

  if (loading) return <LoadingScreen color={accents.hl} />;

  const change = (key: string, fn: (b: Block) => Block | null) =>
    setBlocks(bs => bs.map(b => (b.key === key ? fn(b) : b)).filter(Boolean) as Block[]);

  function addExercise(e: Exercise) {
    setPicker(false);
    setBlocks(bs => [...bs, {
      key: newId(), exercise_id: e.id, name: e.name, kind: e.kind, rest_s: defaultRest(e.kind),
      sets: [emptySet(), emptySet(), emptySet()].slice(0, e.kind === "cardio" ? 1 : 3),
    }]);
  }

  async function save() {
    const payload: RoutinePayload = {
      name, notes: notes.trim() || null, position,
      exercises: blocks.map(b => ({
        exercise_id: b.exercise_id, rest_s: b.rest_s,
        sets: b.sets.map(s => inputsToValues(b.kind, s)),
      })),
    };
    setSaving(true); setError("");
    try {
      if (isNew) await trainingApi.createRoutine(payload);
      else await trainingApi.updateRoutine(params.id, payload);
      toast.success(isNew ? `Rutina «${name.trim()}» creada` : "Rutina guardada");
      router.push("/workouts");
    } catch (e) {
      setError(e instanceof ValidationError ? e.message : "No se pudo guardar. ¿Hay conexión?");
      setSaving(false);
    }
  }

  async function remove() {
    setSaving(true);
    try { await trainingApi.deleteRoutine(params.id); toast.success("Rutina borrada"); router.push("/workouts"); }
    catch { setError("No se pudo borrar. ¿Hay conexión?"); setSaving(false); setConfirmDelete(false); }
  }

  const card = { background: "var(--surface)", border: "1px solid var(--border-col)" };
  const inputStyle = { background: "var(--surface-2)", color: "var(--text-primary)", border: "1px solid var(--border-col)" };

  return (
    <AppShell>
      <main className="max-w-2xl mx-auto px-3 py-4 space-y-3 pb-32">
        <div className="flex items-center justify-between">
          <button onClick={() => router.push("/workouts")} className="text-sm" style={{ color: "var(--text-muted)" }}>← Entrenos</button>
          <button onClick={save} disabled={saving || !name.trim() || blocks.length === 0}
            className="px-5 py-2.5 rounded-xl text-sm font-black disabled:opacity-50"
            style={{ background: accents.main, color: "#fff" }}>{saving ? "Guardando…" : "Guardar rutina"}</button>
        </div>

        <input value={name} onChange={e => setName(e.target.value)} placeholder="Nombre de la rutina (p. ej. Push lunes)"
          className="w-full rounded-xl px-3 py-3 text-lg font-black outline-none" style={inputStyle} />
        <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Notas (opcional)" rows={2}
          className="w-full rounded-xl px-3 py-2 text-sm outline-none resize-none" style={inputStyle} />

        {error && <p className="text-sm text-center" style={{ color: accents.hl2 }}>{error}</p>}

        <p className="text-xs px-1" style={{ color: "var(--text-muted)" }}>
          Los valores de cada serie son el objetivo: al entrenar salen como sugerencia. Puedes dejarlos vacíos.
        </p>

        {blocks.map((b, i) => {
          const wide = b.kind === "weight_reps" || b.kind === "cardio";
          const cols = wide ? "grid-cols-[2rem_1fr_1fr_2rem]" : "grid-cols-[2rem_1fr_2rem]";
          const box = (s: PlanSet, field: keyof Omit<PlanSet, "key">) => (
            <input value={s[field]} inputMode="decimal" placeholder="—"
              onChange={e => change(b.key, x => ({ ...x, sets: x.sets.map(y => y.key === s.key ? { ...y, [field]: e.target.value } : y) }))}
              className="w-full rounded-lg py-2 text-center text-base font-semibold outline-none tabular-nums" style={inputStyle} />
          );
          return (
            <section key={b.key} className="rounded-2xl p-3 space-y-2" style={card}>
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-bold" style={{ color: accents.hl }}>{b.name}</p>
                <div className="flex gap-1 text-xs" style={{ color: "var(--text-muted)" }}>
                  {i > 0 && <button className="px-2" onClick={() => setBlocks(bs => { const a = [...bs]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; return a; })}>↑</button>}
                  {i < blocks.length - 1 && <button className="px-2" onClick={() => setBlocks(bs => { const a = [...bs]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; return a; })}>↓</button>}
                  <button className="px-2" style={{ color: accents.hl2 }} onClick={() => change(b.key, () => null)}>Quitar</button>
                </div>
              </div>
              <div className="flex items-center gap-1 text-xs" style={{ color: "var(--text-muted)" }}>
                Descanso
                <button className="px-2 py-0.5 rounded" style={inputStyle} onClick={() => change(b.key, x => ({ ...x, rest_s: Math.max(0, x.rest_s - 15) }))}>−</button>
                <span className="tabular-nums w-10 text-center">{clock(b.rest_s)}</span>
                <button className="px-2 py-0.5 rounded" style={inputStyle} onClick={() => change(b.key, x => ({ ...x, rest_s: x.rest_s + 15 }))}>+</button>
              </div>
              <div className={`grid ${cols} gap-1.5 text-[10px] uppercase tracking-wider`} style={{ color: "var(--text-muted)" }}>
                <span>Serie</span>
                {b.kind === "weight_reps" && <><span className="text-center">kg</span><span className="text-center">Reps</span></>}
                {b.kind === "reps" && <span className="text-center">Reps</span>}
                {b.kind === "duration" && <span className="text-center">{timeUnit(b.kind)}</span>}
                {b.kind === "cardio" && <><span className="text-center">{timeUnit(b.kind)}</span><span className="text-center">km</span></>}
                <span />
              </div>
              {b.sets.map((s, j) => (
                <div key={s.key} className={`grid ${cols} gap-1.5 items-center`}>
                  <span className="text-sm font-black text-center" style={{ color: "var(--text-primary)" }}>{j + 1}</span>
                  {b.kind === "weight_reps" && <>{box(s, "weight")}{box(s, "reps")}</>}
                  {b.kind === "reps" && box(s, "reps")}
                  {b.kind === "duration" && box(s, "duration")}
                  {b.kind === "cardio" && <>{box(s, "duration")}{box(s, "distance")}</>}
                  <button aria-label="Quitar serie" className="text-sm" style={{ color: "var(--text-muted)" }}
                    onClick={() => change(b.key, x => ({ ...x, sets: x.sets.filter(y => y.key !== s.key) }))}>✕</button>
                </div>
              ))}
              <button onClick={() => change(b.key, x => ({ ...x, sets: [...x.sets, emptySet(x.sets[x.sets.length - 1])] }))}
                className="w-full py-2 text-xs font-bold rounded-lg" style={{ color: "var(--text-muted)", background: "var(--surface-2)" }}>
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

        {!isNew && (
          confirmDelete ? (
            <div className="flex gap-2">
              <button onClick={() => setConfirmDelete(false)} className="flex-1 py-2.5 rounded-xl text-sm" style={inputStyle}>No borrar</button>
              <button onClick={remove} disabled={saving} className="flex-1 py-2.5 rounded-xl text-sm font-black"
                style={{ background: accents.hl2, color: "#fff" }}>Sí, borrar rutina</button>
            </div>
          ) : (
            <button onClick={() => setConfirmDelete(true)} className="w-full py-2 text-xs" style={{ color: "var(--text-muted)" }}>
              Borrar rutina
            </button>
          )
        )}
      </main>

      {picker && catalog && (
        <ExercisePicker catalog={catalog} onClose={() => setPicker(false)} onPick={addExercise}
          onCreated={e => setCatalog(c => c ? { ...c, exercises: [...c.exercises, e].sort((a, b) => a.name.localeCompare(b.name)) } : c)} />
      )}
    </AppShell>
  );
}
