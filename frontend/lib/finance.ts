// Monster Finanzas: types, API calls and money formatting (backend: /finance).
import { BASE, authHeaders, get } from "./api";
import { ValidationError } from "./training";

export type AccountKind = "corriente" | "ahorro" | "efectivo" | "tarjeta" | "inversion";
export type CategoryKind = "gasto" | "ingreso" | "traspaso";
export type Period = "semanal" | "mensual" | "trimestral" | "semestral" | "anual";

export type Account = {
  account_id: string; name: string; kind: AccountKind; owner: string; initial_balance: number;
  position: number; archived: boolean; balance: number;
};
export type Category = {
  category_id: string; name: string; kind: CategoryKind; icon: string; budget_monthly: number | null; position: number;
};
export type Movement = {
  movement_id: string; account_id: string; date: string; amount: number; concept: string;
  category_id: string | null; paid_by: string; note: string | null; source: "manual" | "import" | "suscripcion";
};
export type Subscription = {
  sub_id: string; name: string; amount: number; period: Period; next_date: string;
  account_id: string | null; category_id: string | null; active: boolean; monthly: number;
};
export type Goal = { goal_id: string; name: string; target: number; saved: number; deadline: string | null; position: number };
export type Setup = {
  accounts: Account[]; categories: Category[]; members: string[]; me: string;
  account_kinds: AccountKind[]; periods: Period[];
};
export type Dashboard = {
  today: string; balance: number; accounts: Account[];
  month: { spent: number; income: number; saved: number };
  prev_month: { spent: number; income: number; spent_same_period: number };
  fixed_monthly: number; upcoming: Subscription[];
  daily: { day: number; this: number | null; prev: number | null }[];
  by_category: { category_id: string; name: string; icon: string; spent: number; budget: number | null }[];
  months: { month: string; spent: number; income: number }[];
  goals: Goal[]; members: string[];
};
export type ImportPreview = {
  headers: string[]; rows: string[][]; total_rows: number;
  mapping: { date: number | null; concept: number | null; amount: number | null; amount_out: number | null; amount_in: number | null };
};

export const ACCOUNT_KIND_LABEL: Record<AccountKind, string> = {
  corriente: "Cuenta corriente", ahorro: "Ahorro", efectivo: "Efectivo", tarjeta: "Tarjeta de crédito", inversion: "Inversión",
};
export const PERIOD_LABEL: Record<Period, string> = {
  semanal: "Semanal", mensual: "Mensual", trimestral: "Trimestral", semestral: "Semestral", anual: "Anual",
};

const fmt = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
const fmt0 = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
export const euros = (n: number, decimals = true) => (decimals ? fmt : fmt0).format(n);

export const monthName = (ym: string) =>
  new Date(`${ym}-15T12:00:00`).toLocaleDateString("es-ES", { month: "short" }).replace(".", "");

export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "-45,30", "1.234,5" or "12.5" typed by the user → number. */
export function parseEuros(text: string): number | null {
  let s = text.trim().replace(/\s|€/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

async function send<T>(method: string, path: string, body?: BodyInit, json = true): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(`${BASE}${path}`, {
      method, body, signal: controller.signal,
      headers: { ...authHeaders(), ...(json ? { "Content-Type": "application/json" } : {}) },
    });
    if (res.status === 401) { localStorage.removeItem("token"); window.location.href = "/login"; throw new Error("Sesión caducada"); }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      if (res.status === 400) throw new ValidationError(data.detail ?? "Datos no válidos");
      throw new Error(data.detail ?? `Error ${res.status}`);
    }
    return res.json();
  } catch (err) {
    if ((err as Error).name === "AbortError") throw new Error("El servidor tarda demasiado en responder");
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

const put = <T>(path: string, body: unknown) => send<T>("PUT", path, JSON.stringify(body));
const del = (path: string) => send<{ deleted: string }>("DELETE", path);
const id = (s: string) => encodeURIComponent(s);

export const advisorApi = {
  insights: () => get<{ response: string }>("/ai/finance/insights", 60_000),
  ask: (question: string) => send<{ response: string }>("POST", "/ai/finance/chat", JSON.stringify({ question })),
};

export const financeApi = {
  dashboard: () => get<Dashboard>("/finance/dashboard", 20_000),
  setup: () => get<Setup>("/finance/setup"),
  saveAccount: (accountId: string, a: Omit<Account, "account_id" | "balance">) => put<{ account_id: string }>(`/finance/accounts/${id(accountId)}`, a),
  deleteAccount: (accountId: string) => del(`/finance/accounts/${id(accountId)}`),
  saveCategory: (categoryId: string, c: Omit<Category, "category_id">) => put<{ category_id: string }>(`/finance/categories/${id(categoryId)}`, c),
  deleteCategory: (categoryId: string) => del(`/finance/categories/${id(categoryId)}`),
  movements: (q: { start?: string; end?: string; account_id?: string; category_id?: string }) => {
    const params = new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]);
    params.set("limit", "2000");
    return get<Movement[]>(`/finance/movements?${params}`, 20_000);
  },
  saveMovement: (movementId: string, m: Omit<Movement, "movement_id" | "source" | "paid_by"> & { paid_by?: string }) =>
    put<{ movement_id: string }>(`/finance/movements/${id(movementId)}`, m),
  deleteMovement: (movementId: string) => del(`/finance/movements/${id(movementId)}`),
  subscriptions: () => get<Subscription[]>("/finance/subscriptions"),
  saveSubscription: (subId: string, s: Omit<Subscription, "sub_id" | "monthly">) => put<{ sub_id: string }>(`/finance/subscriptions/${id(subId)}`, s),
  deleteSubscription: (subId: string) => del(`/finance/subscriptions/${id(subId)}`),
  goals: () => get<Goal[]>("/finance/goals"),
  saveGoal: (goalId: string, g: Omit<Goal, "goal_id">) => put<{ goal_id: string }>(`/finance/goals/${id(goalId)}`, g),
  deleteGoal: (goalId: string) => del(`/finance/goals/${id(goalId)}`),
  importPreview: (file: File) => {
    const form = new FormData();
    form.append("file", file, file.name);
    return send<ImportPreview>("POST", "/finance/import/preview", form, false);
  },
  importCommit: (account_id: string, mapping: ImportPreview["mapping"], rows: string[][]) =>
    send<{ imported: number; duplicates: number; invalid: number; categorized: number }>(
      "POST", "/finance/import/commit", JSON.stringify({ account_id, mapping, rows })),
};
