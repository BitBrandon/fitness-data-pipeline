// Shopping list + pantry: types and API calls (backend: /pantry).
import { BASE, authHeaders, get } from "./api";
import { ValidationError } from "./training";
import type { Meal } from "./nutrition";

export type PantryItem = {
  item_id: string; name: string; category: string; unit: string;
  quantity: number; min_quantity: number | null; on_list: boolean; to_buy: number; checked: boolean;
  grams_per_unit: number | null; kcal_per_unit: number | null; protein_per_unit: number | null;
  carbs_per_unit: number | null; fat_per_unit: number | null; code: string | null; last_bought: string | null;
  /** Last price paid for one unit (€). */
  price: number | null;
  /** Expiry date (YYYY-MM-DD) and days left (negative = expired); null without a date. */
  expires: string | null; days_left: number | null;
  low: boolean;
};
export type Template = { template_id: string; name: string; items: { item_id: string; to_buy: number }[] };
export type ReceiptLine = {
  name: string; quantity: number | null; total: number | null; category: string;
  match: { item_id: string; name: string } | null;
};
export type Receipt = { store: string | null; date: string | null; total: number | null; items: ReceiptLine[]; notes: string };
export type PlanIngredient = { name: string; quantity: number; unit: string; category: string };
export type PlanSlot = { date: string; meal: "desayuno" | "comida" | "cena"; dish: string; kcal: number; protein_g: number; ingredients: PlanIngredient[] };
export type ShoppingLine = {
  name: string; unit: string; category: string; needed: number; item_id: string | null; have: number; have_unit: string | null;
  on_list: boolean; to_buy: number; status: "falta" | "suficiente" | "revisar"; checked: boolean;
};
export type PantryData = { items: PantryItem[]; units: string[]; categories: string[] };
export type ItemPayload = Omit<PantryItem, "item_id" | "checked" | "last_bought" | "low" | "to_buy" | "days_left"> & { to_buy?: number | null };

/** "3 ud", "1,5 kg", "2 botellas"… */
export function qty(n: number, unit: string) {
  const v = Number.isInteger(n) ? String(n) : n.toLocaleString("es-ES", { maximumFractionDigits: 2 });
  if (unit === "ud") return v;
  const plural: Record<string, string> = { paquete: "paquetes", lata: "latas", botella: "botellas", bolsa: "bolsas" };
  return `${v} ${n === 1 ? unit : plural[unit] ?? unit}`;
}

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(`${BASE}${path}`, {
      method, signal: controller.signal, body: body === undefined ? undefined : JSON.stringify(body),
      headers: { ...authHeaders(), "Content-Type": "application/json" },
    });
    if (res.status === 401) { localStorage.removeItem("token"); window.location.href = "/login"; throw new Error("Sesión caducada"); }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      if (res.status === 400) throw new ValidationError(data.detail ?? "Datos no válidos");
      throw new Error(data.detail ?? `Error ${res.status}`);
    }
    return res.json();
  } catch (err) {
    if ((err as Error).name === "AbortError") throw new Error("Sin conexión con el servidor");
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

const id = (s: string) => encodeURIComponent(s);

export const pantryApi = {
  items: () => get<PantryData>("/pantry/items"),
  save: (itemId: string, item: ItemPayload) => send<{ item_id: string }>("PUT", `/pantry/items/${id(itemId)}`, item),
  remove: (itemId: string) => send<{ deleted: string }>("DELETE", `/pantry/items/${id(itemId)}`),
  adjust: (itemId: string, delta: number) =>
    send<{ item: PantryItem; added_to_list: boolean }>("POST", `/pantry/items/${id(itemId)}/adjust`, { delta }),
  setList: (itemId: string, on_list: boolean, to_buy?: number) =>
    send<PantryItem>("POST", `/pantry/items/${id(itemId)}/list`, { on_list, to_buy }),
  check: (itemId: string, checked: boolean) => send<PantryItem>("POST", `/pantry/items/${id(itemId)}/check`, { checked }),
  /** prices: price per unit by item; with accountId the spending is also written in Monster Finanzas. */
  /** Photo of a ticket → its lines (nothing is saved yet). */
  readReceipt: async (photo: Blob): Promise<Receipt> => {
    const form = new FormData();
    form.append("photo", photo, "ticket.jpg");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 120_000);
    try {
      const res = await fetch(`${BASE}/pantry/receipt`, { method: "POST", body: form, headers: authHeaders(), signal: controller.signal });
      if (res.status === 401) { localStorage.removeItem("token"); window.location.href = "/login"; throw new Error("Sesión caducada"); }
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail ?? `Error ${res.status}`);
      return res.json();
    } catch (err) {
      if ((err as Error).name === "AbortError") throw new Error("El ticket tarda demasiado en leerse");
      throw err;
    } finally { clearTimeout(timeout); }
  },
  applyReceipt: (lines: { item_id: string | null; name: string; quantity: number; total: number | null; category: string }[], accountId?: string, date?: string | null) =>
    send<{ updated: string[]; created: string[]; expenses: { category: string; amount: number }[] }>("POST", "/pantry/receipt/apply", { lines, account_id: accountId, date }),
  plan: (start: string, days = 7) => get<{ plan: PlanSlot[] }>(`/pantry/plan?start=${start}&days=${days}`),
  generatePlan: (start: string, people: number, kcalGoal: number, days = 7, meals: string[] = ["desayuno", "cena"]) =>
    send<{ slots: number }>("POST", "/pantry/plan/generate", { start, days, people, kcal_goal: kcalGoal, meals }),
  regenerateSlot: (date: string, meal: string, people: number, kcalGoal: number) =>
    send<{ ok: boolean }>("POST", "/pantry/plan/slot/regenerate", { date, meal, people, kcal_goal: kcalGoal }),
  deleteSlot: (date: string, meal: string) => send<{ deleted: string }>("DELETE", `/pantry/plan/slot?date=${date}&meal=${meal}`),
  planShopping: (start: string, days = 7) => get<{ lines: ShoppingLine[] }>(`/pantry/plan/shopping?start=${start}&days=${days}`),
  applyPlanShopping: (lines: { name: string; unit: string; category: string; item_id: string | null; to_buy: number }[]) =>
    send<{ added: string[] }>("POST", "/pantry/plan/shopping/apply", lines),
  templates: () => get<Template[]>("/pantry/templates"),
  saveTemplate: (templateId: string, name: string, items: { item_id: string; to_buy: number }[]) =>
    send<{ template_id: string }>("PUT", `/pantry/templates/${id(templateId)}`, { name, items }),
  deleteTemplate: (templateId: string) => send<{ deleted: string }>("DELETE", `/pantry/templates/${id(templateId)}`),
  applyTemplate: (templateId: string) => send<{ added: string[] }>("POST", `/pantry/templates/${id(templateId)}/apply`),
  finish: (prices: Record<string, number>, accountId?: string) =>
    send<{ bought: string[]; expenses: { category: string; amount: number }[] }>("POST", "/pantry/finish", { prices, account_id: accountId }),
  expense: (lines: { item_id: string; amount: number }[], accountId: string) =>
    send<{ expenses: { category: string; amount: number }[] }>("POST", "/pantry/expense", { lines, account_id: accountId }),
  /** grams: eaten by weight (50 g of a 500 g packet); then `amount` is ignored. */
  consume: (itemId: string, amount: number, date: string, meal: Meal, kcal?: number, deduct = true, grams?: number) =>
    send<{ entry_id: string; item: PantryItem; added_to_list: boolean }>("POST", `/pantry/items/${id(itemId)}/consume`, { amount, date, meal, kcal, deduct, grams }),
};
