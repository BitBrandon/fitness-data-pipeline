// Guarida admin panel: who I am, server status and managing users (backend: /auth/me, /admin).
import { BASE, authHeaders } from "./api";

export type Check = { key: string; label: string; ok: boolean | null; detail: string };
export type Status = { checked_at: string; all_ok: boolean; problems: number; checks: Check[] };
export type AdminUser = { username: string; role: "admin" | "user"; household: string };

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method, headers: { ...authHeaders(), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) { localStorage.removeItem("token"); window.location.href = "/login"; throw new Error("Sesión caducada"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Error ${res.status}`);
  return data as T;
}

export const adminApi = {
  me: () => call<{ username: string; role: "admin" | "user" }>("GET", "/auth/me"),
  status: (refresh = false) => call<Status>("GET", `/admin/status${refresh ? "?refresh=true" : ""}`),
  users: () => call<AdminUser[]>("GET", "/admin/users"),
  createUser: (username: string, password: string, shareHousehold: boolean) =>
    call<{ created: string }>("POST", "/admin/users", { username, password, share_household: shareHousehold }),
  setPassword: (username: string, newPassword: string) =>
    call<{ changed: string }>("POST", `/admin/users/${encodeURIComponent(username)}/password`, { new_password: newPassword }),
  unlock: (username: string) => call<{ unlocked: number }>("POST", `/admin/users/${encodeURIComponent(username)}/unlock`),
};
