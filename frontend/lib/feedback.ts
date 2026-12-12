// Notes to myself about the app (backend: /feedback) and the weekly summary of the home (/summary/week).
import { BASE, authHeaders } from "./api";
import type { Mood } from "@/components/launcher/MonsterScenes";

export type Note = { note_id: string; created_at: string; kind: "idea" | "fallo" | "otro"; text: string; done: number };
export type WeekSummary = {
  nutrition: { days_logged: number; avg_kcal: number | null; avg_protein_g: number | null; prev_avg_kcal: number | null };
  training: { sessions: number; prev_sessions: number };
  activity: { avg_steps: number | null; prev_avg_steps: number | null };
  money: { spent: number | null; prev_spent: number | null };
  expiring: { name: string; days_left: number; quantity: number; unit: string }[];
  moods: { fit: Mood; finanzas: Mood; compra: Mood };
};

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method, headers: { ...authHeaders(), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) { localStorage.removeItem("token"); window.location.href = "/login"; throw new Error("Sesión caducada"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Error ${res.status}`);
  return data as T;
}

export const feedbackApi = {
  list: () => call<Note[]>("GET", "/feedback"),
  add: (text: string, kind: Note["kind"]) => call<{ note_id: string }>("POST", "/feedback", { text, kind }),
  done: (id: string, done: boolean) => call<unknown>("POST", `/feedback/${id}/done`, { done }),
  remove: (id: string) => call<unknown>("DELETE", `/feedback/${id}`),
  week: () => call<WeekSummary>("GET", "/summary/week"),
};
