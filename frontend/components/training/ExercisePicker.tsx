"use client";
import { useMemo, useState } from "react";
import { Catalog, Exercise, Kind, KIND_LABEL, trainingApi, ValidationError } from "@/lib/training";
import { useTheme } from "@/lib/theme";

// "Bíceps" and "biceps" should match while searching
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function ExercisePicker({ catalog, onPick, onClose, onCreated }: {
  catalog: Catalog;
  onPick: (e: Exercise) => void;
  onClose: () => void;
  onCreated: (e: Exercise) => void;
}) {
  const { accents } = useTheme();
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const list = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    return catalog.exercises.filter(e =>
      (!muscle || e.muscle === muscle) &&
      words.every(w => fold(`${e.name} ${e.muscle} ${e.equipment}`).includes(w)));
  }, [catalog, query, muscle]);

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center"
      style={{ background: "rgba(0,0,0,0.6)" }} onClick={onClose}>
      <div className="w-full md:max-w-lg max-h-[88vh] flex flex-col rounded-t-3xl md:rounded-3xl overflow-hidden"
        style={{ background: "var(--surface)", border: "1px solid var(--border-col)" }}
        onClick={e => e.stopPropagation()}>

        <div className="px-4 pt-4 pb-3 space-y-3" style={{ borderBottom: "1px solid var(--border-col)" }}>
          <div className="flex items-center justify-between">
            <h2 className="text-base font-black" style={{ color: "var(--text-primary)" }}>
              {creating ? "Nuevo ejercicio" : "Añadir ejercicio"}
            </h2>
            <button onClick={onClose} className="text-sm px-2 py-1" style={{ color: "var(--text-muted)" }}>Cerrar</button>
          </div>
          {!creating && (
            <>
              <div className="flex gap-2">
                <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar…"
                  className="flex-1 min-w-0 rounded-xl px-3 py-2.5 text-base outline-none"
                  style={{ background: "var(--surface-2)", color: "var(--text-primary)", border: "1px solid var(--border-col)" }} />
                <button onClick={() => setCreating(true)} className="px-3 rounded-xl text-sm font-bold whitespace-nowrap"
                  style={{ background: accents.main, color: "#fff" }}>+ Nuevo</button>
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
                {[null, ...catalog.muscles].map(m => (
                  <button key={m ?? "all"} onClick={() => setMuscle(m)}
                    className="text-xs px-3 py-1.5 rounded-full whitespace-nowrap capitalize"
                    style={muscle === m
                      ? { background: accents.main, color: "#fff" }
                      : { background: "var(--surface-2)", color: "var(--text-muted)" }}>
                    {m ?? "Todos"}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {creating ? (
          <CreateExercise catalog={catalog} initialName={query}
            onCancel={() => setCreating(false)}
            onCreated={e => { onCreated(e); onPick(e); }} />
        ) : (
          <div className="overflow-y-auto flex-1">
            {list.map(e => (
              <button key={e.id} onClick={() => onPick(e)}
                className="w-full text-left px-4 py-3 row-hover"
                style={{ borderBottom: "1px solid var(--border-col)" }}>
                <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                  {e.name}{e.custom && <span className="ml-2 text-[10px]" style={{ color: accents.hl }}>propio</span>}
                </p>
                <p className="text-[11px] capitalize" style={{ color: "var(--text-muted)" }}>
                  {e.muscle} · {e.equipment}
                </p>
              </button>
            ))}
            {list.length === 0 && (
              <div className="px-4 py-6 text-center space-y-3">
                <p className="text-sm" style={{ color: "var(--text-muted)" }}>No está en el catálogo.</p>
                <button onClick={() => setCreating(true)} className="px-5 py-3 rounded-xl text-sm font-black"
                  style={{ background: accents.main, color: "#fff" }}>
                  Crear{query.trim() ? ` «${query.trim()}»` : " ejercicio"}
                </button>
              </div>
            )}
            <button onClick={() => setCreating(true)} className="w-full py-4 text-sm font-bold"
              style={{ color: accents.hl }}>
              + Crear ejercicio{query.trim() ? ` «${query.trim()}»` : ""}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function CreateExercise({ catalog, initialName, onCancel, onCreated }: {
  catalog: Catalog; initialName: string; onCancel: () => void; onCreated: (e: Exercise) => void;
}) {
  const { accents } = useTheme();
  const [name, setName] = useState(initialName.trim());
  const [muscle, setMuscle] = useState(catalog.muscles[0]);
  const [equipment, setEquipment] = useState(catalog.equipment[0]);
  const [kind, setKind] = useState<Kind>("weight_reps");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true); setError("");
    try {
      onCreated(await trainingApi.createExercise({ name, muscle, equipment, kind }));
    } catch (e) {
      setError(e instanceof ValidationError ? e.message : "No se pudo guardar. ¿Hay conexión?");
      setSaving(false);
    }
  }

  const field = "w-full rounded-xl px-3 py-2.5 text-base outline-none capitalize";
  const style = { background: "var(--surface-2)", color: "var(--text-primary)", border: "1px solid var(--border-col)" };
  return (
    <div className="p-4 space-y-3 overflow-y-auto">
      <label className="block text-xs" style={{ color: "var(--text-muted)" }}>Nombre
        <input value={name} onChange={e => setName(e.target.value)} className={field + " mt-1 normal-case"} style={style} />
      </label>
      <label className="block text-xs" style={{ color: "var(--text-muted)" }}>Músculo
        <select value={muscle} onChange={e => setMuscle(e.target.value)} className={field + " mt-1"} style={style}>
          {catalog.muscles.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
      <label className="block text-xs" style={{ color: "var(--text-muted)" }}>Material
        <select value={equipment} onChange={e => setEquipment(e.target.value)} className={field + " mt-1"} style={style}>
          {catalog.equipment.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
      <label className="block text-xs" style={{ color: "var(--text-muted)" }}>Qué se apunta
        <select value={kind} onChange={e => setKind(e.target.value as Kind)} className={field + " mt-1 normal-case"} style={style}>
          {catalog.kinds.map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
      </label>
      {error && <p className="text-sm" style={{ color: accents.hl2 }}>{error}</p>}
      <div className="flex gap-2 pt-1">
        <button onClick={onCancel} className="flex-1 py-3 rounded-xl text-sm font-bold"
          style={{ background: "var(--surface-2)", color: "var(--text-muted)" }}>Volver</button>
        <button onClick={save} disabled={!name.trim() || saving} className="flex-1 py-3 rounded-xl text-sm font-bold disabled:opacity-50"
          style={{ background: accents.main, color: "#fff" }}>{saving ? "Guardando…" : "Crear y añadir"}</button>
      </div>
    </div>
  );
}
