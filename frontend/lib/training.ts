// Training log: types, API calls and the workout in progress (kept in localStorage so a
// closed tab or a lost connection at the gym never loses anything).
import { BASE, authHeaders, get } from "./api";

export type Kind = "weight_reps" | "reps" | "duration" | "cardio";
export type SetType = "normal" | "warmup" | "drop" | "failure";

export type Exercise = {
  id: string; name: string; muscle: string; equipment: string; kind: Kind; custom: boolean;
};
export type Catalog = { exercises: Exercise[]; muscles: string[]; equipment: string[]; kinds: Kind[] };

export type SetValues = {
  weight?: number | null; reps?: number | null; duration_s?: number | null; distance_km?: number | null;
};
export type LastTime = Record<string, { started_at: string; sets: (SetValues & { set_type: SetType })[] }>;

// Inputs are kept as strings while typing ("", "82.5", "1:30"); converted when saving.
type SetInputs = { weight: string; reps: string; duration: string; distance: string };
export type ActiveSet = SetInputs & {
  key: string; set_type: SetType; done: boolean;
  target?: SetInputs;  // planned values from the routine, shown as suggestions
};
export type ActiveExercise = {
  key: string; exercise_id: string; name: string; kind: Kind; rest_s: number; sets: ActiveSet[];
};
export type ActiveWorkout = {
  session_id: string; title: string; routine_id: string | null; started_at: string;
  exercises: ActiveExercise[];
  rest_until: number | null;  // epoch ms when the rest timer ends
  rest_total: number;         // seconds of the running rest timer (for the progress bar)
  editing?: { ended_at: string | null } | null;  // editing a saved workout: no timer, keep its times
};

export type RoutineBlock = {
  exercise_id: string; name: string; kind: Kind; rest_s: number | null; sets: SetValues[];
};
export type Routine = {
  routine_id: string; name: string; notes: string | null; position: number; updated_at: string;
  exercises: RoutineBlock[];
};
export type RoutinePayload = {
  name: string; notes: string | null; position: number;
  exercises: { exercise_id: string; rest_s: number | null; sets: SetValues[] }[];
};

export type SessionSummary = {
  session_id: string; title: string; routine_id: string | null; started_at: string; ended_at: string | null;
  notes: string | null; source: "app" | "hevy"; duration_min: number | null; total_sets: number;
  total_volume: number; exercises: string[];
};
export type SessionDetail = Omit<SessionSummary, "exercises"> & {
  exercises: { exercise_id: string; name: string; kind: Kind; sets: (SetValues & { set_type: SetType })[] }[];
};

export type SessionPayload = {
  title: string; routine_id: string | null; started_at: string; ended_at: string | null;
  exercises: { exercise_id: string; rest_s: number; sets: (SetValues & { set_type: SetType })[] }[];
};

export const KIND_LABEL: Record<Kind, string> = {
  weight_reps: "Peso × repeticiones", reps: "Solo repeticiones", duration: "Tiempo", cardio: "Cardio",
};
export const SET_TYPE_LABEL: Record<SetType, string> = {
  normal: "Normal", warmup: "Calentamiento", drop: "Drop set", failure: "Al fallo",
};
export const DEFAULT_REST_S = 90;

// ── ids (crypto.randomUUID only exists on https/localhost, not on http://192.168.x.x) ──
export function newId(prefix = ""): string {
  const c = typeof crypto !== "undefined" ? crypto : undefined;
  if (c?.randomUUID) return prefix + c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  return prefix + Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

// ── formatting ────────────────────────────────────────────────────────────────
export function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const mm = String(m).padStart(h ? 2 : 1, "0"), ss = String(sec).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

const num = (n: number) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(2)));

export function describeSet(kind: Kind, s: SetValues): string {
  if (kind === "weight_reps") return `${num(s.weight ?? 0)} kg × ${num(s.reps ?? 0)}`;
  if (kind === "reps") return `${num(s.reps ?? 0)} reps`;
  if (kind === "duration") return clock(s.duration_s ?? 0);
  const parts = [s.duration_s ? clock(s.duration_s) : null, s.distance_km ? `${num(s.distance_km)} km` : null];
  return parts.filter(Boolean).join(" · ") || "—";
}

export function parseNumber(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Time is typed as seconds for "duration" (plancha) and minutes for "cardio" (cinta):
 *  the phone's number keypad has no ":" key. */
export function timeUnit(kind: Kind): "seg" | "min" { return kind === "cardio" ? "min" : "seg"; }

/** Text shown in the inputs for a value from "last time" or a routine. */
export function valuesToInputs(kind: Kind, s: SetValues | undefined) {
  const secs = s?.duration_s;
  return {
    weight: s?.weight != null ? num(s.weight) : "",
    reps: s?.reps != null ? num(s.reps) : "",
    duration: secs != null ? num(kind === "cardio" ? secs / 60 : secs) : "",
    distance: s?.distance_km != null ? num(s.distance_km) : "",
  };
}

export function inputsToValues(kind: Kind, s: Pick<ActiveSet, "weight" | "reps" | "duration" | "distance">): SetValues {
  const v: SetValues = {};
  if (kind === "weight_reps") { v.weight = parseNumber(s.weight); v.reps = parseNumber(s.reps); }
  if (kind === "reps") v.reps = parseNumber(s.reps);
  if (kind === "duration" || kind === "cardio") {
    const t = parseNumber(s.duration);
    v.duration_s = t == null ? null : Math.round(kind === "cardio" ? t * 60 : t);
  }
  if (kind === "cardio") v.distance_km = parseNumber(s.distance);
  return v;
}

export function hasValues(kind: Kind, s: ActiveSet): boolean {
  return Object.values(inputsToValues(kind, s)).some(v => v != null);
}

// ── workout in progress (localStorage) ────────────────────────────────────────
const ACTIVE_KEY = "mf_active_workout";
const PENDING_KEY = "mf_pending_workouts";

export function loadActive(): ActiveWorkout | null {
  if (typeof window === "undefined") return null;
  try { return JSON.parse(localStorage.getItem(ACTIVE_KEY) ?? "null"); } catch { return null; }
}
export function saveActive(w: ActiveWorkout) { localStorage.setItem(ACTIVE_KEY, JSON.stringify(w)); }
export function clearActive() { localStorage.removeItem(ACTIVE_KEY); }

export function newWorkout(title = ""): ActiveWorkout {
  const hour = new Date().getHours();
  const auto = hour < 12 ? "Entreno de mañana" : hour < 20 ? "Entreno de tarde" : "Entreno de noche";
  return {
    session_id: newId("s_"), title: title || auto, routine_id: null,
    started_at: new Date().toISOString(), exercises: [], rest_until: null, rest_total: 0,
  };
}

export function newSet(prev?: ActiveSet): ActiveSet {
  return {
    key: newId(), set_type: "normal", done: false,
    weight: prev?.weight ?? "", reps: prev?.reps ?? "", duration: prev?.duration ?? "", distance: prev?.distance ?? "",
  };
}

export function defaultRest(kind: Kind): number {
  return kind === "cardio" ? 0 : kind === "duration" ? 60 : DEFAULT_REST_S;
}

/** Start a workout from a routine: its exercises and planned sets as suggestions. */
export function workoutFromRoutine(r: Routine): ActiveWorkout {
  return {
    ...newWorkout(r.name), routine_id: r.routine_id,
    exercises: r.exercises.map(b => ({
      key: newId(), exercise_id: b.exercise_id, name: b.name, kind: b.kind,
      rest_s: b.rest_s ?? defaultRest(b.kind),
      sets: (b.sets.length ? b.sets : [{}]).map(v => ({ ...newSet(), target: valuesToInputs(b.kind, v) })),
    })),
  };
}

/** Open a saved workout for editing: every saved set comes back ticked. */
export function workoutFromSession(d: SessionDetail): ActiveWorkout {
  return {
    session_id: d.session_id, title: d.title, routine_id: d.routine_id, started_at: d.started_at,
    rest_until: null, rest_total: 0, editing: { ended_at: d.ended_at },
    exercises: d.exercises.map(b => ({
      key: newId(), exercise_id: b.exercise_id, name: b.name, kind: b.kind, rest_s: defaultRest(b.kind),
      sets: b.sets.map(v => ({ ...newSet(), ...valuesToInputs(b.kind, v), set_type: v.set_type, done: true })),
    })),
  };
}

/** A saved workout as a routine (sets become the planned values; warm-ups are left out). */
export function routineFromSession(d: SessionDetail): RoutinePayload {
  return {
    name: d.title, notes: null, position: 0,
    exercises: d.exercises.map(b => ({
      exercise_id: b.exercise_id, rest_s: defaultRest(b.kind),
      sets: b.sets.filter(x => x.set_type !== "warmup")
        .map(x => ({ weight: x.weight, reps: x.reps, duration_s: x.duration_s, distance_km: x.distance_km })),
    })).filter(b => b.sets.length > 0),
  };
}

/** Only ticked sets are saved, like in Hevy. */
export function toPayload(w: ActiveWorkout, endedAt: Date): SessionPayload {
  return {
    title: w.title, routine_id: w.routine_id, started_at: w.started_at,
    // Editing keeps the original end time (old Hevy workouts have none)
    ended_at: w.editing ? w.editing.ended_at : endedAt.toISOString(),
    exercises: w.exercises
      .map(ex => ({
        exercise_id: ex.exercise_id, rest_s: ex.rest_s,
        sets: ex.sets.filter(s => s.done).map(s => ({ set_type: s.set_type, ...inputsToValues(ex.kind, s) })),
      }))
      .filter(ex => ex.sets.length > 0),
  };
}

// ── finished workouts that could not be sent yet ──────────────────────────────
type Pending = { session_id: string; payload: SessionPayload };

function loadPending(): Pending[] {
  try { return JSON.parse(localStorage.getItem(PENDING_KEY) ?? "[]"); } catch { return []; }
}
export function pendingCount(): number { return typeof window === "undefined" ? 0 : loadPending().length; }

export function queuePending(session_id: string, payload: SessionPayload) {
  const rest = loadPending().filter(p => p.session_id !== session_id);
  localStorage.setItem(PENDING_KEY, JSON.stringify([...rest, { session_id, payload }]));
}

/** Retry every queued workout. Returns how many were sent. */
export async function flushPending(): Promise<number> {
  let sent = 0;
  for (const p of loadPending()) {
    try {
      await trainingApi.saveSession(p.session_id, p.payload);
      localStorage.setItem(PENDING_KEY, JSON.stringify(loadPending().filter(x => x.session_id !== p.session_id)));
      sent++;
    } catch (e) {
      if (e instanceof ValidationError) {  // the server will never accept it: drop it
        localStorage.setItem(PENDING_KEY, JSON.stringify(loadPending().filter(x => x.session_id !== p.session_id)));
      }
    }
  }
  return sent;
}

// ── API ───────────────────────────────────────────────────────────────────────
/** 400 from the API: the data is wrong, retrying will not help. Message is in Spanish. */
export class ValidationError extends Error {}

async function send<T>(method: string, path: string, body?: unknown, timeoutMs = 15_000): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    if (res.status === 401) {
      localStorage.removeItem("token");
      window.location.href = "/login";
      throw new Error("Sesión caducada");
    }
    if (res.status === 400) {
      const data = await res.json().catch(() => ({}));
      throw new ValidationError(data.detail ?? "Datos no válidos");
    }
    if (!res.ok) throw new Error(`Error ${res.status}`);
    return res.json();
  } catch (err) {
    if ((err as Error).name === "AbortError") throw new Error("Sin conexión con el servidor");
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export const trainingApi = {
  catalog: () => get<Catalog>("/training/exercises"),
  createExercise: (e: { name: string; muscle: string; equipment: string; kind: Kind }) =>
    send<Exercise>("POST", "/training/exercises", e),
  lastTime: (ids: string[]) =>
    ids.length ? get<LastTime>(`/training/last?exercise_ids=${ids.map(encodeURIComponent).join(",")}`)
               : Promise.resolve({} as LastTime),
  saveSession: (id: string, payload: SessionPayload) =>
    send<{ session_id: string }>("PUT", `/training/sessions/${encodeURIComponent(id)}`, payload),
  sessions: (limit = 20, offset = 0) => get<SessionSummary[]>(`/training/sessions?limit=${limit}&offset=${offset}`),
  session: (id: string) => get<SessionDetail>(`/training/sessions/${encodeURIComponent(id)}`),
  deleteSession: (id: string) => send<{ deleted: string }>("DELETE", `/training/sessions/${encodeURIComponent(id)}`),
  routines: () => get<Routine[]>("/training/routines"),
  createRoutine: (r: RoutinePayload) => send<{ routine_id: string }>("POST", "/training/routines", r),
  updateRoutine: (id: string, r: RoutinePayload) =>
    send<{ routine_id: string }>("PUT", `/training/routines/${encodeURIComponent(id)}`, r),
  deleteRoutine: (id: string) => send<{ deleted: string }>("DELETE", `/training/routines/${encodeURIComponent(id)}`),
};
