// Meal log: types and API calls (backend: /nutrition).
import { BASE, authHeaders, get } from "./api";
import { ValidationError } from "./training";

export type Meal = "desayuno" | "comida" | "merienda" | "cena" | "picoteo";
export const MEAL_LABEL: Record<Meal, string> = {
  desayuno: "Desayuno", comida: "Comida", merienda: "Merienda", cena: "Cena", picoteo: "Picoteo",
};

export type Macros = { kcal: number; protein_g: number | null; carbs_g: number | null; fat_g: number | null };
export type FoodEntry = Macros & {
  entry_id: string; date: string; meal: Meal; name: string; grams: number | null;
  source: "manual" | "off" | "ia" | "despensa"; code: string | null; logged_at: string;
};
export type DayLog = { date: string; totals: Macros; meals: Record<Meal, FoodEntry[]> };
export type DayTotal = Macros & { date: string; entries: number };
export type NutritionConfig = { meals: Meal[]; photo_analysis: boolean; today: string };

/** Open Food Facts product, values per 100 g. */
export type Product = {
  code: string | null; name: string; brand: string | null; kcal_100g: number;
  protein_100g: number | null; carbs_100g: number | null; fat_100g: number | null;
  serving_size: string | null; image_url: string | null;
  /** Weight of the whole package in grams, when Open Food Facts knows it. */
  package_g?: number | null;
  /** Shopping list only: pantry section guessed from the database the product came from. */
  category_hint?: string | null;
  /** Common food from our own table (huevo frito...) rather than a packaged product. */
  generic?: boolean;
  /** How it is usually counted: 1 huevo = 50 g. */
  unit?: { label: string; plural: string; grams: number } | null;
};
/** A saved dish: one portion with its calories and macros. */
export type MyFood = {
  food_id: string; name: string; grams: number | null; kcal: number; protein_g: number | null;
  carbs_g: number | null; fat_g: number | null; code: string | null; uses: number; last_used: string | null;
};
export type RecentFood = Macros & {
  entry_id: string; name: string; meal: Meal; grams: number | null; code: string | null;
  last_date: string; times: number; saved: boolean;
};
type WeekStats = { days_logged: number; avg_kcal: number | null; avg_protein_g: number | null; avg_carbs_g: number | null; avg_fat_g: number | null };
export type Weekly = {
  days: (Macros & { date: string })[]; this_week: WeekStats; prev_week: WeekStats;
  weight: { latest: number | null; latest_date: string | null; change_vs_week_ago: number | null };
};
export type PhotoItem = { name: string; grams: number; kcal: number; protein_g: number; carbs_g: number; fat_g: number };
export type PhotoEstimate = { items: PhotoItem[]; notes: string };

export type IdeaFood = { name: string; category: string; grams: number; kcal: number; protein_g: number; carbs_g: number; fat_g: number };
export type GeneratedIdea = { name: string; why: string; uses: string[]; grams: number; kcal: number; protein_g: number; carbs_g: number; fat_g: number };
export type EntryPayload = Omit<FoodEntry, "entry_id" | "logged_at" | "code" | "grams"> & {
  grams: number | null; code?: string | null;
};

/** Default meal for the current time of day. */
export function mealForNow(d = new Date()): Meal {
  const h = d.getHours();
  return h < 11 ? "desayuno" : h < 16 ? "comida" : h < 19 ? "merienda" : h < 23 ? "cena" : "picoteo";
}

/** Product per-100 g values scaled to the eaten grams. */
export function scale(p: Product, grams: number): Macros {
  const f = grams / 100;
  const r = (v: number | null) => (v == null ? null : Math.round(v * f * 10) / 10);
  return { kcal: Math.round(p.kcal_100g * f), protein_g: r(p.protein_100g), carbs_g: r(p.carbs_100g), fat_g: r(p.fat_100g) };
}

export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function send<T>(method: string, path: string, body?: BodyInit, json = true, timeoutMs = 20_000): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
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

export const nutritionApi = {
  config: () => get<NutritionConfig>("/nutrition/config"),
  day: (date: string) => get<DayLog>(`/nutrition/day?date=${date}`),
  summary: (days = 30) => get<DayTotal[]>(`/nutrition/summary?days=${days}`),
  saveEntry: (id: string, e: EntryPayload) =>
    send<{ entry_id: string }>("PUT", `/nutrition/entries/${encodeURIComponent(id)}`, JSON.stringify(e)),
  deleteEntry: (id: string) => send<{ deleted: string }>("DELETE", `/nutrition/entries/${encodeURIComponent(id)}`),
  searchFoods: (q: string) => get<Product[]>(`/nutrition/foods?q=${encodeURIComponent(q)}`, 20_000),
  /** anything=true (shopping list): also pet food, hygiene and household products, even without calories. */
  barcode: (code: string, anything = false) => get<Product>(`/nutrition/foods/barcode/${encodeURIComponent(code)}${anything ? "?anything=true" : ""}`, 25_000).catch(e => {
    if (/404/.test((e as Error).message)) throw new Error(anything
      ? "No encuentro ese producto en las bases abiertas. Ponle el nombre y el precio a mano."
      : "Ese producto no está en Open Food Facts. Búscalo por nombre o apúntalo a mano.");
    throw e;
  }),
  recent: () => get<RecentFood[]>("/nutrition/recent"),
  myFoods: () => get<MyFood[]>("/nutrition/my-foods"),
  saveMyFood: (id: string, f: Omit<MyFood, "food_id" | "uses" | "last_used">) =>
    send<{ food_id: string }>("PUT", `/nutrition/my-foods/${encodeURIComponent(id)}`, JSON.stringify(f)),
  deleteMyFood: (id: string) => send<{ deleted: string }>("DELETE", `/nutrition/my-foods/${encodeURIComponent(id)}`),
  logMyFood: (id: string, date: string, meal: Meal, multiplier: number) =>
    send<{ entry_id: string }>("POST", `/nutrition/my-foods/${encodeURIComponent(id)}/log`, JSON.stringify({ date, meal, multiplier })),
  repeatEntry: (entryId: string, date: string, meal: Meal, multiplier: number) =>
    send<{ entry_id: string }>("POST", `/nutrition/entries/${encodeURIComponent(entryId)}/repeat`, JSON.stringify({ date, meal, multiplier })),
  weekly: () => get<Weekly>("/nutrition/weekly"),
  ideas: () => get<{ popular: IdeaFood[]; favorites: MyFood[] }>("/nutrition/ideas"),
  generateIdeas: (meal: Meal, kcalGoal: number) =>
    send<{ ideas: GeneratedIdea[]; pantry_items: number }>("POST", "/nutrition/ideas/generate", JSON.stringify({ meal, kcal_goal: kcalGoal }), true, 60_000),
  analyzePhoto: (photo: Blob, hint: string) => {
    const form = new FormData();
    form.append("photo", photo, "comida.jpg");
    form.append("hint", hint);
    return send<PhotoEstimate>("POST", "/nutrition/analyze", form, false, 90_000);
  },
};

/** Phone photos are huge: shrink to ~1568 px JPEG before sending (Claude doesn't need more). */
export async function shrinkPhoto(file: File, maxSide = 1568): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const ratio = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * ratio);
  canvas.height = Math.round(bitmap.height * ratio);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error("No se pudo preparar la foto"))), "image/jpeg", 0.85));
}
