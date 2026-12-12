"use client";
// Lista de la compra + despensa. Made for the phone in the shop: big tick boxes, instant updates.
import { useBackClose } from "@/lib/useBackClose";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Check, Loader2, Minus, Plus, Receipt as ReceiptIcon, Search, ShoppingCart, Star, X } from "lucide-react";
import BackToApp from "@/components/launcher/BackToApp";
import { toast } from "sonner";
import LoadingScreen from "@/components/LoadingScreen";
import MonsterLogo from "@/components/MonsterLogo";
import ThemePicker from "@/components/ThemePicker";
import { Actions, Field, Sheet, inputClass, inputStyle } from "@/components/finance/Sheet";
import MenuTab from "@/components/compra/MenuTab";
import { useTheme } from "@/lib/theme";
import { newId, ValidationError } from "@/lib/training";
import { Product, nutritionApi, shrinkPhoto } from "@/lib/nutrition";
import { Account, financeApi } from "@/lib/finance";
import ScanButton from "@/components/meals/ScanButton";
import { PantryData, PantryItem, Receipt, Template, pantryApi, qty } from "@/lib/pantry";

type Tab = "lista" | "menu" | "despensa";
const card = { background: "var(--surface)", border: "1px solid var(--border-col)" };
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function byCategory(items: PantryItem[]) {
  const groups = new Map<string, PantryItem[]>();
  for (const i of items) groups.set(i.category, [...(groups.get(i.category) ?? []), i]);
  return [...groups.entries()];
}

export default function CompraPage() {
  const router = useRouter();
  const { accents } = useTheme();
  const [data, setData] = useState<PantryData | null>(null);
  const [tab, setTab] = useState<Tab>("lista");
  const [quick, setQuick] = useState("");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Partial<PantryItem> | null>(null);
  const [finishOpen, setFinishOpen] = useState(false);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [scanned, setScanned] = useState<Product | null>(null);
  const [savingList, setSavingList] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [reading, setReading] = useState(false);
  const ticketRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => pantryApi.items().then(setData).catch(() => toast.error("No se pudo cargar la lista", { description: "¿Hay conexión?" })), []);
  const loadTemplates = useCallback(() => pantryApi.templates().then(setTemplates).catch(() => {}), []);
  useEffect(() => {
    if (!localStorage.getItem("token")) { router.replace("/login"); return; }
    load();
    loadTemplates();
  }, [router, load, loadTemplates]);

  /** Change the screen now, save in the background; if it fails, reload the truth. */
  const optimistic = useCallback(async (itemId: string, patch: Partial<PantryItem>, call: () => Promise<unknown>) => {
    setData(d => d && { ...d, items: d.items.map(i => (i.item_id === itemId ? { ...i, ...patch } : i)) });
    try { return await call(); }
    catch { toast.error("No se pudo guardar", { description: "¿Hay conexión?" }); load(); }
  }, [load]);

  const list = useMemo(() => data?.items.filter(i => i.on_list) ?? [], [data]);
  const toGet = list.filter(i => !i.checked);
  const inCart = list.filter(i => i.checked);
  const expiring = useMemo(() => (data?.items ?? []).filter(i => i.quantity > 0 && i.days_left != null && i.days_left <= 5).sort((a, b) => (a.days_left ?? 0) - (b.days_left ?? 0)), [data]);
  const running = useMemo(() => data?.items.filter(i => i.low && !i.on_list) ?? [], [data]);
  const suggestions = useMemo(() => {
    const q = fold(quick.trim());
    if (!q || !data) return [];
    return data.items.filter(i => !i.on_list && fold(i.name).includes(q)).slice(0, 5);
  }, [quick, data]);
  const pantry = useMemo(() => {
    const q = fold(search.trim());
    return (data?.items ?? []).filter(i => !q || fold(i.name).includes(q));
  }, [data, search]);

  if (!data) return <LoadingScreen color={accents.hl} />;

  /** Barcode scanned on the list: a product we know goes straight to the list, a new one opens the form filled in. */
  async function scanToList(code: string) {
    const known = data!.items.find(i => i.code === code);
    if (known) {
      if (known.on_list) toast.message(`«${known.name}» ya está en la lista`);
      else { await addToList(known); toast.success(`«${known.name}» a la lista`); }
      return;
    }
    try {
      const p = await nutritionApi.barcode(code, true);
      setScanned(p);
      setEditing({ unit: "ud", category: "Otros", quantity: 0, on_list: true, to_buy: 1, code: p.code ?? code, name: "" });
    } catch (e) {
      toast.error((e as Error).message || "No se pudo buscar el código", { description: code });
      setEditing({ unit: "ud", category: "Otros", quantity: 0, on_list: true, to_buy: 1, code });
    }
  }

  async function onTicket(file: File | undefined) {
    if (!file) return;
    setReading(true);
    try { setReceipt(await pantryApi.readReceipt(await shrinkPhoto(file, 2400))); }
    catch (e) { toast.error((e as Error).message || "No se pudo leer el ticket"); }
    finally { setReading(false); if (ticketRef.current) ticketRef.current.value = ""; }
  }

  async function useTemplate(t: Template) {
    try {
      const r = await pantryApi.applyTemplate(t.template_id);
      toast.success(`«${t.name}»: ${r.added.length} producto(s) a la lista`);
      load();
    } catch { toast.error("No se pudo cargar la lista"); }
  }

  async function saveCurrentList() {
    const name = window.prompt("¿Cómo quieres llamar a esta lista? (por ejemplo: «La de siempre»)")?.trim();
    if (!name) return;
    setSavingList(true);
    try {
      await pantryApi.saveTemplate(newId("tp_"), name, list.map(i => ({ item_id: i.item_id, to_buy: i.to_buy || 1 })));
      toast.success(`Lista «${name}» guardada`);
      loadTemplates();
    } catch (e) { toast.error(e instanceof ValidationError ? e.message : "No se pudo guardar la lista"); }
    finally { setSavingList(false); }
  }

  async function removeTemplate(t: Template) {
    if (!window.confirm(`¿Borrar la lista «${t.name}»?`)) return;
    try { await pantryApi.deleteTemplate(t.template_id); loadTemplates(); } catch { toast.error("No se pudo borrar"); }
  }

  async function addToList(item: PantryItem) {
    setQuick("");
    await optimistic(item.item_id, { on_list: true }, () => pantryApi.setList(item.item_id, true, item.to_buy || 1));
  }

  async function quickAdd() {
    const name = quick.trim();
    if (!name) return;
    const existing = data!.items.find(i => fold(i.name) === fold(name));
    if (existing) return addToList(existing);
    setQuick("");
    try {
      await pantryApi.save(newId("it_"), { name, category: "Otros", unit: "ud", quantity: 0, min_quantity: null, on_list: true, to_buy: 1,
        grams_per_unit: null, kcal_per_unit: null, protein_per_unit: null, carbs_per_unit: null, fat_per_unit: null, code: null, price: null, expires: null });
      load();
    } catch (e) { toast.error(e instanceof ValidationError ? e.message : "No se pudo añadir"); }
  }

  const money = (v: number) => v.toLocaleString("es-ES", { style: "currency", currency: "EUR" });

  async function adjust(item: PantryItem, delta: number) {
    const next = Math.max(0, item.quantity + delta);
    const r = await optimistic(item.item_id, { quantity: next }, () => pantryApi.adjust(item.item_id, delta)) as { added_to_list?: boolean } | undefined;
    if (r?.added_to_list) { toast(`${item.name} se está acabando`, { description: "La he añadido a la lista." }); load(); }
  }

  const Row = ({ i }: { i: PantryItem }) => (
    <motion.div layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, height: 0 }}
      className="flex items-center gap-3 px-4 py-2.5" style={{ borderTop: "1px solid var(--border-col)" }}>
      <button onClick={() => optimistic(i.item_id, { checked: !i.checked }, () => pantryApi.check(i.item_id, !i.checked))}
        aria-label={i.checked ? "Quitar del carro" : "Al carro"} className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors"
        style={i.checked ? { background: "#00C950", color: "#fff" } : { border: `2px solid ${accents.light}`, color: "transparent" }}>
        <Check size={18} strokeWidth={3} />
      </button>
      <div className="flex-1 min-w-0" onClick={() => setEditing(i)}>
        <p className="text-base truncate" style={{ color: i.checked ? "var(--text-muted)" : "var(--text-primary)", textDecoration: i.checked ? "line-through" : "none" }}>{i.name}</p>
        <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>En casa: {qty(i.quantity, i.unit)}</p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button onClick={() => i.to_buy > 1 && optimistic(i.item_id, { to_buy: i.to_buy - 1 }, () => pantryApi.setList(i.item_id, true, i.to_buy - 1))}
          className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: "var(--surface-2)", color: "var(--text-muted)" }} aria-label="Menos"><Minus size={14} /></button>
        <span className="text-sm font-black w-14 text-center tabular-nums" style={{ color: "var(--text-primary)" }}>{qty(i.to_buy, i.unit)}</span>
        <button onClick={() => optimistic(i.item_id, { to_buy: i.to_buy + 1 }, () => pantryApi.setList(i.item_id, true, i.to_buy + 1))}
          className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: "var(--surface-2)", color: "var(--text-muted)" }} aria-label="Más"><Plus size={14} /></button>
        <button onClick={() => optimistic(i.item_id, { on_list: false, checked: false }, () => pantryApi.setList(i.item_id, false))}
          className="w-7 h-7 flex items-center justify-center" style={{ color: "var(--text-muted)" }} aria-label="Quitar de la lista"><X size={15} /></button>
      </div>
    </motion.div>
  );

  return (
    <div className="min-h-screen" style={{ background: "var(--bg)" }}>
      {/* header */}
      <header className="sticky top-0 z-20 px-4 pt-3 pb-2 space-y-3" style={{ background: "var(--bg-nav)", borderBottom: "1px solid var(--border-col)" }}>
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2">
          <BackToApp variant="icon" />
          <Link href="/" className="flex items-center gap-2" title="Volver a la Guarida">
            <MonsterLogo size={26} />
            <span className="text-sm font-black uppercase tracking-widest" style={{ color: "var(--text-primary)", textShadow: "0 0 6px var(--c-main)" }}>
              Lista <span style={{ color: "var(--c-hl)" }}>de la compra</span>
            </span>
          </Link>
          </div>
          <div className="flex items-center gap-3" style={{ color: "var(--text-muted)" }}>
            <ThemePicker compact />
          </div>
        </div>
        <div className="max-w-2xl mx-auto grid grid-cols-3 gap-1 p-1 rounded-xl" style={{ background: "var(--surface-2)" }}>
          {(["lista", "menu", "despensa"] as Tab[]).map(t => (
            <button key={t} onClick={() => setTab(t)} className="py-2 rounded-lg text-sm font-bold capitalize"
              style={tab === t ? { background: "var(--surface)", color: "var(--text-primary)" } : { color: "var(--text-muted)" }}>
              {t === "lista" ? `Lista (${toGet.length})` : t === "menu" ? "Menú" : `Despensa (${data.items.length})`}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-4 space-y-4 pb-32">
        {tab === "lista" && (
          <>
            {/* quick add */}
            <div className="relative">
              <div className="flex gap-2">
                <input value={quick} onChange={e => setQuick(e.target.value)} onKeyDown={e => e.key === "Enter" && quickAdd()}
                  placeholder="Añadir: leche, huevos, ensaladas…" className="flex-1 min-w-0 rounded-xl px-3 py-3 text-base outline-none" style={inputStyle} />
                <button onClick={quickAdd} disabled={!quick.trim()} className="px-4 rounded-xl disabled:opacity-40" style={{ background: accents.main, color: "#fff" }} aria-label="Añadir">
                  <Plus size={20} />
                </button>
                <ScanButton onCode={scanToList} className="px-4 rounded-xl flex items-center justify-center" style={{ background: "var(--surface)", color: "var(--c-hl)", border: "1px solid var(--border-col)" }} />
              </div>
              {suggestions.length > 0 && (
                <div className="absolute z-10 left-0 right-12 mt-1 rounded-xl overflow-hidden shadow-xl" style={card}>
                  {suggestions.map(s => (
                    <button key={s.item_id} onClick={() => addToList(s)} className="w-full px-3 py-2.5 text-left text-sm row-hover flex justify-between"
                      style={{ color: "var(--text-primary)" }}>
                      <span>{s.name}</span><span className="text-[11px]" style={{ color: "var(--text-muted)" }}>en casa: {qty(s.quantity, s.unit)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <input ref={ticketRef} type="file" accept="image/*" className="hidden" onChange={e => onTicket(e.target.files?.[0])} />
            <button onClick={() => ticketRef.current?.click()} disabled={reading}
              className="w-full py-3 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
              style={{ ...card, color: "var(--text-primary)" }}>
              {reading ? <Loader2 size={16} className="animate-spin" /> : <ReceiptIcon size={16} style={{ color: accents.hl }} />}
              {reading ? "Leyendo el ticket…" : "Subir el ticket de la compra"}
            </button>

            {(templates.length > 0 || list.length > 0) && (
              <div className="rounded-2xl p-3 space-y-2" style={card}>
                <p className="text-xs font-bold flex items-center gap-1.5" style={{ color: "var(--text-primary)" }}><Star size={13} style={{ color: accents.hl }} /> Listas habituales</p>
                {templates.length === 0 && <p className="text-xs" style={{ color: "var(--text-muted)" }}>Guarda la lista que repites (por ejemplo «La de siempre») y cárgala con un toque.</p>}
                <div className="flex flex-wrap gap-1.5">
                  {templates.map(t => (
                    <span key={t.template_id} className="inline-flex items-center rounded-full overflow-hidden" style={{ background: "var(--surface-2)" }}>
                      <button onClick={() => useTemplate(t)} className="text-xs pl-3 pr-2 py-1.5 font-semibold" style={{ color: "var(--text-primary)" }}>
                        {t.name} <span style={{ color: "var(--text-muted)" }}>· {t.items.length}</span>
                      </button>
                      <button onClick={() => removeTemplate(t)} aria-label={`Borrar ${t.name}`} className="pr-2.5 pl-1 py-1.5" style={{ color: "var(--text-muted)" }}><X size={12} /></button>
                    </span>
                  ))}
                  {list.length > 0 && (
                    <button onClick={saveCurrentList} disabled={savingList} className="text-xs px-3 py-1.5 rounded-full flex items-center gap-1 font-semibold disabled:opacity-50"
                      style={{ border: `1px dashed ${accents.hl}88`, color: accents.hl }}>
                      <Plus size={12} /> Guardar esta lista
                    </button>
                  )}
                </div>
              </div>
            )}

            {running.length > 0 && (
              <div className="rounded-2xl p-3 space-y-2" style={{ ...card, borderColor: `${accents.hl}55` }}>
                <p className="text-xs font-bold" style={{ color: accents.hl }}>Se está acabando</p>
                <div className="flex flex-wrap gap-1.5">
                  {running.map(i => (
                    <button key={i.item_id} onClick={() => addToList(i)} className="text-xs px-3 py-1.5 rounded-full flex items-center gap-1"
                      style={{ background: "var(--surface-2)", color: "var(--text-primary)" }}>
                      <Plus size={12} /> {i.name} <span style={{ color: "var(--text-muted)" }}>({qty(i.quantity, i.unit)})</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {list.length === 0 && (
              <div className="text-center py-12 space-y-2">
                <ShoppingCart className="mx-auto" size={36} style={{ color: accents.hl }} />
                <p className="text-sm" style={{ color: "var(--text-muted)" }}>La lista está vacía. Escribe arriba lo que falta.</p>
              </div>
            )}

            <AnimatePresence initial={false}>
              {byCategory(toGet).map(([category, items]) => (
                <section key={category} className="rounded-2xl overflow-hidden" style={card}>
                  <p className="px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>{category}</p>
                  {items.map(i => <Row key={i.item_id} i={i} />)}
                </section>
              ))}
            </AnimatePresence>

            {inCart.length > 0 && (
              <section className="rounded-2xl overflow-hidden" style={{ ...card, opacity: 0.85 }}>
                <p className="px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wider" style={{ color: "#00C950" }}>En el carro ({inCart.length})</p>
                {inCart.map(i => <Row key={i.item_id} i={i} />)}
              </section>
            )}
          </>
        )}

        {tab === "menu" && <MenuTab onListChanged={() => { load(); setTab("lista"); }} />}

        {tab === "despensa" && (
          <>
            <div className="flex gap-2">
              <div className="flex-1 flex items-center gap-2 rounded-xl px-3" style={inputStyle}>
                <Search size={16} style={{ color: "var(--text-muted)" }} />
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar en casa" className="flex-1 bg-transparent py-3 text-base outline-none" />
              </div>
              <button onClick={() => setEditing({ unit: "ud", category: "Otros" })}
                className="px-4 rounded-xl flex items-center gap-1 text-sm font-bold" style={{ background: accents.main, color: "#fff" }}>
                <Plus size={16} /> Producto
              </button>
            </div>
            {data.items.length === 0 && (
              <p className="text-sm text-center py-10" style={{ color: "var(--text-muted)" }}>
                Aquí verás lo que hay en casa. Se llena solo al terminar una compra, o añade productos a mano.
              </p>
            )}
            {expiring.length > 0 && (
              <div className="rounded-2xl p-3 space-y-1.5" style={{ ...card, borderColor: "#FF9F0A66" }}>
                <p className="text-xs font-bold" style={{ color: "#FF9F0A" }}>Gástalo pronto</p>
                {expiring.map(i => (
                  <button key={i.item_id} onClick={() => setEditing(i)} className="w-full flex justify-between text-left text-sm py-0.5" style={{ color: "var(--text-primary)" }}>
                    <span className="truncate">{i.name} <span style={{ color: "var(--text-muted)" }}>· {qty(i.quantity, i.unit)}</span></span>
                    <span className="shrink-0 font-bold" style={{ color: (i.days_left ?? 0) <= 1 ? "#FF3B30" : "#FF9F0A" }}>
                      {(i.days_left ?? 0) < 0 ? "caducado" : i.days_left === 0 ? "hoy" : i.days_left === 1 ? "mañana" : `${i.days_left} días`}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {byCategory(pantry).map(([category, items]) => (
              <section key={category} className="rounded-2xl overflow-hidden lift" style={card}>
                <p className="px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>{category}</p>
                {items.map(i => (
                  <div key={i.item_id} className="flex items-center gap-3 px-4 py-2.5" style={{ borderTop: "1px solid var(--border-col)" }}>
                    <button onClick={() => setEditing(i)} className="flex-1 min-w-0 text-left">
                      <p className="text-sm truncate" style={{ color: i.quantity > 0 ? "var(--text-primary)" : "var(--text-muted)" }}>{i.name}</p>
                      <p className="text-[11px]" style={{ color: i.low ? accents.hl : "var(--text-muted)" }}>
                        {i.days_left != null && i.days_left <= 7 && i.quantity > 0 && (
                          <b className="mr-1.5" style={{ color: i.days_left <= 2 ? "#FF3B30" : "#FF9F0A" }}>
                            {i.days_left < 0 ? "Caducado" : i.days_left === 0 ? "Caduca hoy" : i.days_left === 1 ? "Caduca mañana" : `Caduca en ${i.days_left} días`}
                          </b>
                        )}
                        {i.on_list ? "En la lista" : i.low ? "Se está acabando" : i.kcal_per_unit != null ? `${i.kcal_per_unit} kcal por ${i.unit === "ud" ? "unidad" : i.unit}` : " "}
                      </p>
                    </button>
                    <button onClick={() => adjust(i, -1)} disabled={i.quantity <= 0} className="w-8 h-8 rounded-lg flex items-center justify-center disabled:opacity-30"
                      style={{ background: "var(--surface-2)", color: "var(--text-primary)" }} aria-label="Gastar uno"><Minus size={15} /></button>
                    <span className="text-base font-black w-16 text-center tabular-nums" style={{ color: "var(--text-primary)" }}>{qty(i.quantity, i.unit)}</span>
                    <button onClick={() => adjust(i, 1)} className="w-8 h-8 rounded-lg flex items-center justify-center"
                      style={{ background: "var(--surface-2)", color: "var(--text-primary)" }} aria-label="Añadir uno"><Plus size={15} /></button>
                    <button onClick={() => !i.on_list && addToList(i)} disabled={i.on_list} className="text-[11px] font-bold px-2.5 py-1.5 rounded-lg disabled:opacity-40"
                      style={{ background: i.on_list ? "transparent" : `${accents.main}22`, color: accents.light }}>
                      {i.on_list ? <ShoppingCart size={14} /> : "Falta"}
                    </button>
                  </div>
                ))}
              </section>
            ))}
          </>
        )}
      </main>

      {tab === "lista" && inCart.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-30 px-4 pb-[max(env(safe-area-inset-bottom),1rem)] pt-3"
          style={{ background: "linear-gradient(transparent, var(--bg-solid) 35%)" }}>
          <button onClick={() => setFinishOpen(true)} className="max-w-2xl mx-auto w-full py-4 rounded-2xl text-base font-black flex items-center justify-center gap-2"
            style={{ background: "linear-gradient(135deg,#00A843,#00C950)", color: "#fff", boxShadow: "0 0 20px rgba(0,201,80,0.35)" }}>
            <Check size={18} /> Terminar compra · {inCart.length} a la despensa
          </button>
        </div>
      )}

      {receipt && <ReceiptSheet receipt={receipt} items={data.items} categories={data.categories} onClose={() => setReceipt(null)}
        onDone={() => { setReceipt(null); load(); }} />}
      {finishOpen && <FinishSheet items={inCart} money={money} onClose={() => setFinishOpen(false)}
        onDone={() => { setFinishOpen(false); load(); }} />}
      {editing && <ItemSheet value={editing} data={data} product={scanned} onClose={() => { setEditing(null); setScanned(null); }} onSaved={() => { setEditing(null); setScanned(null); load(); }} />}
    </div>
  );
}

function ItemSheet({ value, data, product, onClose, onSaved }: {
  value: Partial<PantryItem>; data: PantryData; product?: Product | null; onClose: () => void; onSaved: () => void;
}) {
  useBackClose(onClose);
  const s = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));
  const [f, setF] = useState({
    name: value.name ?? "", category: value.category ?? "Otros", unit: value.unit ?? "ud",
    quantity: value.quantity == null ? "" : s(value.quantity), min: s(value.min_quantity), grams: s(value.grams_per_unit),
    kcal: s(value.kcal_per_unit), protein: s(value.protein_per_unit), carbs: s(value.carbs_per_unit), fat: s(value.fat_per_unit),
    price: s(value.price),
    expires: value.expires ?? "",
  });
  const [spend, setSpend] = useState(true);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [account, setAccount] = useState("");
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  useEffect(() => {
    financeApi.setup().then(s => { const a = s.accounts.filter(x => !x.archived); setAccounts(a); setAccount(a[0]?.account_id ?? ""); }).catch(() => {}).finally(() => setAccountsLoaded(true));
  }, []);
  const [code, setCode] = useState(value.code ?? null);
  const [saving, setSaving] = useState(false);
  const [offQuery, setOffQuery] = useState("");
  const [offResults, setOffResults] = useState<Product[] | null>(null);
  const [offLoading, setOffLoading] = useState(false);
  const isNew = !value.item_id;
  const [idRef] = useState(() => newId("it_"));
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF(v => ({ ...v, [k]: e.target.value }));
  const n = (t: string) => { const x = Number(t.replace(",", ".")); return t.trim() && Number.isFinite(x) ? x : null; };

  async function searchOff() {
    if (offQuery.trim().length < 2) return;
    setOffLoading(true);
    try { setOffResults(await nutritionApi.searchFoods(offQuery.trim())); }
    catch { toast.error("Open Food Facts no responde"); setOffResults([]); }
    finally { setOffLoading(false); }
  }

  /** Fill calories per unit from a product (per 100 g) and the grams of one unit. */
  function applyProduct(p: Product) {
    const grams = n(f.grams) ?? (f.unit === "g" || f.unit === "ml" ? 1 : p.package_g ?? 100);   // a packet counts as the whole packet when we know its weight
    const r = (v: number | null) => (v == null ? "" : String(Math.round(v * grams) / 100).replace(".", ","));
    const name = p.brand && !p.name.toLowerCase().includes(p.brand.toLowerCase()) ? `${p.name} ${p.brand}` : p.name;
    const category = p.category_hint && data.categories.includes(p.category_hint) ? p.category_hint : null;
    setF(v => ({ ...v, name: v.name || name, ...(category && v.category === "Otros" ? { category } : {}),
      ...(p.kcal_100g == null ? {} : { grams: String(grams), kcal: r(p.kcal_100g), protein: r(p.protein_100g), carbs: r(p.carbs_100g), fat: r(p.fat_100g) }) }));
    setCode(p.code);
    setOffResults(null);
    toast.success(p.kcal_100g == null ? "Producto encontrado" : "Valores rellenados",
      { description: p.kcal_100g == null ? name : `${p.name} · ${grams} g por ${f.unit === "ud" ? "unidad" : f.unit}` });
  }

  // a product scanned on the list opens this form already filled in
  useEffect(() => { if (product) applyProduct(product); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function scanned(code: string) {
    try {
      const p = await nutritionApi.barcode(code, true);
      applyProduct(p);
    } catch (e) {
      toast.error((e as Error).message || "No se pudo buscar el código", { description: code });
    }
  }

  async function save() {
    setSaving(true);
    try {
      await pantryApi.save(value.item_id ?? idRef, {
        name: f.name, category: f.category, unit: f.unit, quantity: n(f.quantity) ?? 0, min_quantity: n(f.min),
        on_list: value.on_list ?? false, to_buy: value.to_buy ?? 1, grams_per_unit: n(f.grams), kcal_per_unit: n(f.kcal),
        protein_per_unit: n(f.protein), carbs_per_unit: n(f.carbs), fat_per_unit: n(f.fat), code, price: n(f.price), expires: f.expires || null,
      });
      const itemId = value.item_id ?? idRef;
      if (isNew && spend && account && n(f.price) && (n(f.quantity) ?? 0) > 0) {
        try { await pantryApi.expense([{ item_id: itemId, amount: Math.round(n(f.price)! * n(f.quantity)! * 100) / 100 }], account); toast.success("Gasto apuntado en Finanzas"); }
        catch { toast.error("Guardado, pero no se pudo apuntar el gasto"); }
      }
      toast.success(isNew ? `«${f.name}» añadido` : "Guardado");
      onSaved();
    } catch (e) { toast.error(e instanceof ValidationError ? e.message : "No se pudo guardar"); setSaving(false); }
  }

  async function remove() {
    try { await pantryApi.remove(value.item_id!); toast.success("Producto borrado"); onSaved(); }
    catch { toast.error("No se pudo borrar"); }
  }

  const unitWord = f.unit === "ud" ? "unidad" : f.unit;
  return (
    <Sheet title={isNew ? "Nuevo producto" : f.name || "Producto"} onClose={onClose}>
      <ScanButton onCode={scanned} label="Escanear código de barras" className="w-full py-3 rounded-xl text-sm font-black flex items-center justify-center gap-2"
        style={{ background: "linear-gradient(135deg,var(--c-main),var(--c-light))", color: "#fff" }} />
      <Field label="Nombre *"><input autoFocus={isNew} value={f.name} onChange={set("name")} placeholder="Ensalada" className={inputClass} style={inputStyle} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Sección">
          <select value={f.category} onChange={set("category")} className={inputClass} style={inputStyle}>
            {data.categories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Se cuenta en">
          <select value={f.unit} onChange={set("unit")} className={inputClass} style={inputStyle}>
            {data.units.map(u => <option key={u} value={u}>{u === "ud" ? "unidades" : u}</option>)}
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="En casa ahora (unidades) *"><input value={f.quantity} onChange={set("quantity")} inputMode="decimal" placeholder="0" className={inputClass} style={{ ...inputStyle, ...(n(f.quantity) == null ? { borderColor: "#FF3B30" } : {}) }} /></Field>
        <Field label="Mínimo (avisa al bajar)"><input value={f.min} onChange={set("min")} inputMode="decimal" placeholder="—" className={inputClass} style={inputStyle} /></Field>
      </div>
      <Field label="Caduca el (opcional)"><input type="date" value={f.expires} onChange={set("expires")} className={inputClass} style={inputStyle} /></Field>
      <Field label={`Precio por ${unitWord} (€)`}><input value={f.price} onChange={set("price")} inputMode="decimal" placeholder="1,25" className={inputClass} style={inputStyle} /></Field>
      {isNew && accountsLoaded && accounts.length === 0 && n(f.price) != null && (
        <p className="text-xs rounded-xl p-3" style={{ background: "var(--surface-2)", color: "var(--text-muted)" }}>
          Para apuntar el gasto en Finanzas, crea primero una cuenta allí (por ejemplo «Efectivo» o tu banco).
        </p>
      )}
      {isNew && accounts.length > 0 && n(f.price) != null && (n(f.quantity) ?? 0) > 0 && (
        <div className="rounded-xl p-3 space-y-2" style={{ background: "var(--surface-2)" }}>
          <label className="flex items-center gap-2 text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
            <input type="checkbox" checked={spend} onChange={e => setSpend(e.target.checked)} className="w-4 h-4" />
            Apuntar {(n(f.price)! * n(f.quantity)!).toLocaleString("es-ES", { style: "currency", currency: "EUR" })} como gasto en Finanzas
          </label>
          {spend && accounts.length > 1 && (
            <select value={account} onChange={e => setAccount(e.target.value)} className={inputClass} style={inputStyle}>
              {accounts.map(a => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}
            </select>
          )}
        </div>
      )}

      <div className="rounded-xl p-3 space-y-2" style={{ background: "var(--surface-2)" }}>
        <p className="text-xs font-bold" style={{ color: "var(--text-primary)" }}>Para apuntarlo en Comidas (opcional)</p>
        <div className="grid grid-cols-2 gap-2">
          <Field label={`Gramos por ${unitWord}`}><input value={f.grams} onChange={set("grams")} inputMode="decimal" placeholder="250" className={inputClass} style={inputStyle} /></Field>
          <Field label={`kcal por ${unitWord}`}><input value={f.kcal} onChange={set("kcal")} inputMode="decimal" placeholder="180" className={inputClass} style={inputStyle} /></Field>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Proteína g"><input value={f.protein} onChange={set("protein")} inputMode="decimal" className={inputClass} style={inputStyle} /></Field>
          <Field label="Hidratos g"><input value={f.carbs} onChange={set("carbs")} inputMode="decimal" className={inputClass} style={inputStyle} /></Field>
          <Field label="Grasa g"><input value={f.fat} onChange={set("fat")} inputMode="decimal" className={inputClass} style={inputStyle} /></Field>
        </div>
        <div className="flex gap-2">
          <input value={offQuery} onChange={e => setOffQuery(e.target.value)} onKeyDown={e => e.key === "Enter" && searchOff()}
            placeholder="Rellenar desde Open Food Facts o escanear…" className="flex-1 min-w-0 rounded-xl px-3 py-2 text-sm outline-none" style={inputStyle} />
          <button onClick={searchOff} className="px-3 rounded-xl" style={{ background: "var(--c-main)", color: "#fff" }} aria-label="Buscar">
            {offLoading ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
          </button>
        </div>
        {offResults?.length === 0 && <p className="text-xs" style={{ color: "var(--text-muted)" }}>Sin resultados.</p>}
        {offResults?.slice(0, 6).map((p, i) => (
          <button key={`${p.code}-${i}`} onClick={() => applyProduct(p)} className="w-full text-left text-sm flex justify-between gap-2 py-1.5 row-hover rounded-lg px-1"
            style={{ color: "var(--text-primary)" }}>
            <span className="truncate">{p.name}{p.brand && <span style={{ color: "var(--text-muted)" }}> · {p.brand}</span>}</span>
            <span className="shrink-0 text-xs" style={{ color: "var(--c-hl)" }}>{Math.round(p.kcal_100g)} kcal/100 g</span>
          </button>
        ))}
        <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>Pon primero los gramos de una {unitWord}: los valores de Open Food Facts vienen por 100 g.</p>
      </div>
      <Actions onCancel={onClose} onSave={save} saving={saving} disabled={!f.name.trim() || n(f.quantity) == null} onDelete={isNew ? undefined : remove} />
      {(!f.name.trim() || n(f.quantity) == null) && (
        <p className="text-[11px] text-center" style={{ color: "var(--text-muted)" }}>* Obligatorio: el nombre y cuántas unidades hay en casa (0 si aún no lo tienes). El precio es opcional.</p>
      )}
    </Sheet>
  );
}

/** "Terminar compra": price of each product, and whether to write the spending in Finanzas. */
function FinishSheet({ items, money, onClose, onDone }: {
  items: PantryItem[]; money: (v: number) => string; onClose: () => void; onDone: () => void;
}) {
  useBackClose(onClose);
  const [prices, setPrices] = useState<Record<string, string>>(
    () => Object.fromEntries(items.map(i => [i.item_id, i.price == null ? "" : String(i.price).replace(".", ",")])));
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [account, setAccount] = useState("");
  const [toFinanzas, setToFinanzas] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    financeApi.setup().then(s => { const a = s.accounts.filter(x => !x.archived); setAccounts(a); setAccount(a[0]?.account_id ?? ""); }).catch(() => {});
  }, []);
  const num = (t: string) => { const x = Number(t.replace(",", ".")); return t.trim() && Number.isFinite(x) && x >= 0 ? x : null; };
  const total = items.reduce((sum, i) => sum + (num(prices[i.item_id] ?? "") ?? 0) * i.to_buy, 0);

  async function finish() {
    setSaving(true);
    try {
      const unit: Record<string, number> = {};
      for (const i of items) { const v = num(prices[i.item_id] ?? ""); if (v != null) unit[i.item_id] = v; }
      const r = await pantryApi.finish(unit, toFinanzas && account && total > 0 ? account : undefined);
      toast.success(`¡Compra hecha! ${r.bought.length} producto(s) a la despensa`,
        { description: r.expenses.length ? r.expenses.map(e => `${e.category}: ${money(e.amount)}`).join(" · ") : r.bought.join(", ") });
      onDone();
    } catch (e) { toast.error(e instanceof ValidationError ? e.message : "No se pudo terminar la compra"); setSaving(false); }
  }

  return (
    <Sheet title="Terminar compra" onClose={onClose}>
      <p className="text-xs" style={{ color: "var(--text-muted)" }}>Precio de una unidad (déjalo vacío si no lo sabes). Se recuerda para la próxima vez.</p>
      <div className="space-y-1.5">
        {items.map(i => (
          <div key={i.item_id} className="flex items-center gap-2">
            <span className="flex-1 min-w-0 text-sm truncate" style={{ color: "var(--text-primary)" }}>
              {i.name} <span style={{ color: "var(--text-muted)" }}>× {qty(i.to_buy, i.unit)}</span>
            </span>
            <input value={prices[i.item_id] ?? ""} onChange={e => setPrices(p => ({ ...p, [i.item_id]: e.target.value }))}
              inputMode="decimal" placeholder="€" className="w-20 rounded-lg px-2 py-1.5 text-sm text-right outline-none" style={inputStyle} />
          </div>
        ))}
      </div>
      <div className="flex justify-between text-sm font-black pt-1" style={{ color: "var(--text-primary)" }}>
        <span>Total</span><span>{money(total)}</span>
      </div>
      {accounts.length > 0 && total > 0 && (
        <div className="rounded-xl p-3 space-y-2" style={{ background: "var(--surface-2)" }}>
          <label className="flex items-center gap-2 text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
            <input type="checkbox" checked={toFinanzas} onChange={e => setToFinanzas(e.target.checked)} className="w-4 h-4" />
            Apuntar el gasto en Finanzas (por tipo de producto)
          </label>
          {toFinanzas && accounts.length > 1 && (
            <select value={account} onChange={e => setAccount(e.target.value)} className={inputClass} style={inputStyle}>
              {accounts.map(a => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}
            </select>
          )}
        </div>
      )}
      <Actions onCancel={onClose} onSave={finish} saving={saving} saveLabel="Terminar compra" />
    </Sheet>
  );
}

/** A ticket read by the AI: review each line, fix what is wrong, then it updates the pantry (and Finanzas). */
function ReceiptSheet({ receipt, items, categories, onClose, onDone }: {
  receipt: Receipt; items: PantryItem[]; categories: string[]; onClose: () => void; onDone: () => void;
}) {
  useBackClose(onClose);
  type L = { use: boolean; name: string; qty: string; total: string; category: string; itemId: string };
  const txt = (v: number | null | undefined) => (v == null ? "" : String(v).replace(".", ","));
  const [lines, setLines] = useState<L[]>(() => receipt.items.map(l => ({
    use: true, name: l.match?.name ?? l.name, qty: txt(l.quantity ?? 1), total: txt(l.total), category: l.category, itemId: l.match?.item_id ?? "",
  })));
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [account, setAccount] = useState("");
  const [toFinanzas, setToFinanzas] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    financeApi.setup().then(s => { const a = s.accounts.filter(x => !x.archived); setAccounts(a); setAccount(a[0]?.account_id ?? ""); }).catch(() => {});
  }, []);
  const num = (t: string) => { const x = Number(t.replace(",", ".")); return t.trim() && Number.isFinite(x) && x >= 0 ? x : null; };
  const set = (i: number, patch: Partial<L>) => setLines(ls => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  const used = lines.filter(l => l.use);
  const sum = Math.round(used.reduce((a, l) => a + (num(l.total) ?? 0), 0) * 100) / 100;
  const missing = used.filter(l => !l.name.trim() || num(l.qty) == null || !num(l.qty) || num(l.total) == null).length;
  const diff = receipt.total != null ? Math.round((receipt.total - sum) * 100) / 100 : null;
  const money = (v: number) => v.toLocaleString("es-ES", { style: "currency", currency: "EUR" });
  const small = "rounded-lg px-2 py-1.5 text-sm outline-none";

  async function confirm() {
    setSaving(true);
    try {
      const r = await pantryApi.applyReceipt(used.map(l => ({
        item_id: l.itemId || null, name: l.name.trim(), quantity: num(l.qty) ?? 1, total: num(l.total), category: l.category,
      })), toFinanzas && account ? account : undefined, receipt.date);
      toast.success(`Ticket guardado: ${r.updated.length} actualizados, ${r.created.length} nuevos`,
        { description: r.expenses.length ? r.expenses.map(e => `${e.category}: ${money(e.amount)}`).join(" · ") : undefined });
      onDone();
    } catch (e) { toast.error(e instanceof ValidationError ? e.message : "No se pudo guardar el ticket"); setSaving(false); }
  }

  return (
    <Sheet title="Ticket de la compra" onClose={onClose}>
      <p className="text-xs" style={{ color: "var(--text-muted)" }}>
        {[receipt.store, receipt.date && new Date(`${receipt.date}T12:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "short" }),
          receipt.total != null && `total ${money(receipt.total)}`].filter(Boolean).join(" · ") || "No he podido leer los datos de cabecera"}
      </p>
      {receipt.notes && <p className="text-[11px] rounded-lg p-2" style={{ background: "var(--surface-2)", color: "var(--text-muted)" }}>{receipt.notes}</p>}
      {lines.length === 0 && <p className="text-sm" style={{ color: "var(--text-muted)" }}>No he encontrado productos. Prueba con una foto más recta y con más luz.</p>}
      <div className="space-y-2">
        {lines.map((l, i) => {
          const bad = l.use && (num(l.qty) == null || !num(l.qty) || num(l.total) == null || !l.name.trim());
          return (
            <div key={i} className="rounded-xl p-2 space-y-1.5" style={{ background: "var(--surface-2)", opacity: l.use ? 1 : 0.45, border: `1px solid ${bad ? "#FF3B30" : "transparent"}` }}>
              <div className="flex items-center gap-2">
                <input type="checkbox" checked={l.use} onChange={e => set(i, { use: e.target.checked })} className="w-4 h-4 shrink-0" aria-label="Incluir" />
                <input value={l.name} onChange={e => set(i, { name: e.target.value, itemId: "" })} className={small + " flex-1 min-w-0"} style={inputStyle} />
              </div>
              <div className="grid grid-cols-[3.5rem_1fr_1fr] gap-2 items-center">
                <input value={l.qty} onChange={e => set(i, { qty: e.target.value })} inputMode="decimal" aria-label="Unidades" className={small + " text-center"} style={inputStyle} />
                <input value={l.total} onChange={e => set(i, { total: e.target.value })} inputMode="decimal" placeholder="€ línea" aria-label="Importe" className={small} style={inputStyle} />
                <select value={l.itemId} onChange={e => { const it = items.find(x => x.item_id === e.target.value); set(i, { itemId: e.target.value, ...(it ? { name: it.name, category: it.category } : {}) }); }}
                  className={small + " min-w-0"} style={inputStyle}>
                  <option value="">{l.itemId ? "" : "Producto nuevo"}</option>
                  {items.map(it => <option key={it.item_id} value={it.item_id}>{it.name}</option>)}
                </select>
              </div>
              {!l.itemId && l.use && (
                <select value={l.category} onChange={e => set(i, { category: e.target.value })} className={small + " w-full"} style={inputStyle}>
                  {categories.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              )}
            </div>
          );
        })}
      </div>
      <div className="text-sm space-y-0.5">
        <div className="flex justify-between font-black" style={{ color: "var(--text-primary)" }}><span>Suma de las líneas</span><span>{money(sum)}</span></div>
        {diff != null && Math.abs(diff) > 0.009 && (
          <p className="text-xs" style={{ color: "#FF9F0A" }}>El ticket dice {money(receipt.total!)}: {diff > 0 ? `faltan ${money(diff)}` : `sobran ${money(-diff)}`}. Revisa las líneas.</p>
        )}
        {missing > 0 && <p className="text-xs" style={{ color: "#FF3B30" }}>{missing} línea(s) sin unidades o importe (en rojo).</p>}
      </div>
      {accounts.length > 0 && sum > 0 && (
        <div className="rounded-xl p-3 space-y-2" style={{ background: "var(--surface-2)" }}>
          <label className="flex items-center gap-2 text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
            <input type="checkbox" checked={toFinanzas} onChange={e => setToFinanzas(e.target.checked)} className="w-4 h-4" />
            Apuntar el gasto en Finanzas
          </label>
          {toFinanzas && accounts.length > 1 && (
            <select value={account} onChange={e => setAccount(e.target.value)} className={inputClass} style={inputStyle}>
              {accounts.map(a => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}
            </select>
          )}
        </div>
      )}
      <Actions onCancel={onClose} onSave={confirm} saving={saving} disabled={used.length === 0 || missing > 0} saveLabel="Guardar ticket" />
    </Sheet>
  );
}
