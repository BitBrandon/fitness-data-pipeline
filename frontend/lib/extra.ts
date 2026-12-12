// Exercise the watch does not count (punching bag, home exercises) and the injury note (backend: /extra-activity, /prefs).
import { BASE, authHeaders } from "./api";

export type ExtraItem = { name: string; minutes: number; kcal: number };
export type Estimate = { items: ExtraItem[]; kcal: number; minutes: number; notes: string; weight_kg: number | null };
export type Extra = { entry_id: string; date: string; title: string; minutes: number; kcal: number; items: ExtraItem[] };

async function call<T>(method: string, path: string, body?: unknown, timeout = 30_000): Promise<T> {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(`${BASE}${path}`, {
      method, signal: controller.signal, headers: { ...authHeaders(), ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) { localStorage.removeItem("token"); window.location.href = "/login"; throw new Error("Sesión caducada"); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Error ${res.status}`);
    return data as T;
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error("Tarda demasiado; prueba otra vez.");
    throw e;
  } finally { clearTimeout(t); }
}

export const extraApi = {
  estimate: (text: string) => call<Estimate>("POST", "/extra-activity/estimate", { text }, 60_000),
  save: (title: string, kcal: number, minutes: number, items: ExtraItem[], date?: string) =>
    call<{ entry_id: string }>("POST", "/extra-activity", { title, kcal, minutes, items, date }),
  list: (days = 14) => call<Extra[]>("GET", `/extra-activity?days=${days}`),
  remove: (id: string) => call<unknown>("DELETE", `/extra-activity/${id}`),
  getInjury: () => call<{ value: string }>("GET", "/prefs/injury").then(r => r.value),
  setInjury: (value: string) => call<{ value: string }>("PUT", "/prefs/injury", { value }).then(r => r.value),
};
