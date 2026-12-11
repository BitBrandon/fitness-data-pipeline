"use client";
// Movements month by month: filters, totals, add/edit by hand.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, FileUp, Plus } from "lucide-react";
import { toast } from "sonner";
import LoadingScreen from "@/components/LoadingScreen";
import { CategoryIcon } from "@/components/finance/ui";
import { Actions, Field, Sheet, inputClass, inputStyle } from "@/components/finance/Sheet";
import { useTheme } from "@/lib/theme";
import { newId, ValidationError } from "@/lib/training";
import { Movement, Setup, euros, financeApi, localDate, parseEuros } from "@/lib/finance";

const card = { background: "var(--surface)", border: "1px solid var(--border-col)" };

function monthBounds(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return { start: `${ym}-01`, end: `${ym}-${String(last).padStart(2, "0")}` };
}
function shiftMonth(ym: string, n: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 15);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function MovimientosPage() {
  const { accents } = useTheme();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [month, setMonth] = useState(localDate().slice(0, 7));
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [items, setItems] = useState<Movement[] | null>(null);
  const [editing, setEditing] = useState<Partial<Movement> | null>(null);

  const load = useCallback(async () => {
    const { start, end } = monthBounds(month);
    try { setItems(await financeApi.movements({ start, end, account_id: accountId, category_id: categoryId })); }
    catch { toast.error("No se pudieron cargar los movimientos"); }
  }, [month, accountId, categoryId]);

  useEffect(() => {
    financeApi.setup().then(s => {
      setSetup(s);
      // "?nuevo=1" from the Resumen button opens the form straight away
      if (new URLSearchParams(window.location.search).get("nuevo") && s.accounts.length) {
        setEditing({ date: localDate(), amount: undefined, account_id: s.accounts.find(a => !a.archived)?.account_id });
      }
    }).catch(() => toast.error("No se pudo cargar"));
  }, []);
  useEffect(() => { load(); }, [load]);

  const cats = useMemo(() => new Map(setup?.categories.map(c => [c.category_id, c]) ?? []), [setup]);
  const accs = useMemo(() => new Map(setup?.accounts.map(a => [a.account_id, a]) ?? []), [setup]);
  const byDay = useMemo(() => {
    const groups = new Map<string, Movement[]>();
    for (const m of items ?? []) groups.set(m.date, [...(groups.get(m.date) ?? []), m]);
    return [...groups.entries()];
  }, [items]);

  if (!setup || !items) return <LoadingScreen color={accents.hl} />;

  const isTransfer = (m: Movement) => m.category_id && cats.get(m.category_id)?.kind === "traspaso";
  const spent = -items.filter(m => m.amount < 0 && !isTransfer(m)).reduce((t, m) => t + m.amount, 0);
  const income = items.filter(m => m.amount > 0 && !isTransfer(m)).reduce((t, m) => t + m.amount, 0);
  const uncategorized = items.filter(m => !m.category_id).length;
  const monthLabel = new Date(`${month}-15T12:00:00`).toLocaleDateString("es-ES", { month: "long", year: "numeric" });
  const selectStyle = { ...inputStyle, fontSize: 13 };

  return (
    <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[9px] tracking-[0.3em] font-semibold uppercase" style={{ color: accents.hl }}>Finanzas</p>
          <h1 className="text-xl font-black" style={{ color: "var(--text-primary)" }}>Movimientos</h1>
        </div>
        <div className="flex gap-2">
          <Link href="/finanzas/importar" className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl" style={{ ...card, color: "var(--text-primary)" }}>
            <FileUp size={14} /> Importar
          </Link>
          <button disabled={!setup.accounts.length}
            onClick={() => setEditing({ date: localDate(), account_id: accountId || setup.accounts.find(a => !a.archived)?.account_id })}
            className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl disabled:opacity-50" style={{ background: accents.main, color: "#fff" }}>
            <Plus size={14} /> Nuevo
          </button>
        </div>
      </div>
      {!setup.accounts.length && (
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>
          Primero crea una cuenta en <Link href="/finanzas/cuentas" className="underline">Cuentas</Link>.
        </p>
      )}

      {/* month + filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-xl px-1 py-1" style={card}>
          <button onClick={() => setMonth(shiftMonth(month, -1))} className="p-1.5" aria-label="Mes anterior" style={{ color: "var(--text-muted)" }}><ChevronLeft size={18} /></button>
          <span className="text-xs font-bold px-1 capitalize min-w-28 text-center" style={{ color: "var(--text-primary)" }}>{monthLabel}</span>
          <button onClick={() => setMonth(shiftMonth(month, 1))} className="p-1.5" aria-label="Mes siguiente" style={{ color: "var(--text-muted)" }}><ChevronRight size={18} /></button>
        </div>
        <select value={accountId} onChange={e => setAccountId(e.target.value)} className="rounded-xl px-2 py-2" style={selectStyle}>
          <option value="">Todas las cuentas</option>
          {setup.accounts.map(a => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}
        </select>
        <select value={categoryId} onChange={e => setCategoryId(e.target.value)} className="rounded-xl px-2 py-2" style={selectStyle}>
          <option value="">Todas las categorías</option>
          {setup.categories.map(c => <option key={c.category_id} value={c.category_id}>{c.name}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl p-4 lift" style={card}>
          <p className="text-[9px] uppercase tracking-widest" style={{ color: "var(--text-muted)" }}>Gastos</p>
          <p className="text-xl font-black tabular-nums" style={{ color: accents.hl2 }}>{euros(spent)}</p>
        </div>
        <div className="rounded-2xl p-4 lift" style={card}>
          <p className="text-[9px] uppercase tracking-widest" style={{ color: "var(--text-muted)" }}>Ingresos</p>
          <p className="text-xl font-black tabular-nums" style={{ color: "#00C950" }}>{euros(income)}</p>
        </div>
      </div>
      {uncategorized > 0 && (
        <p className="text-xs" style={{ color: accents.hl }}>{uncategorized} movimiento(s) sin categoría: tócalos para asignarla.</p>
      )}

      {byDay.length === 0 && <p className="text-sm text-center py-8" style={{ color: "var(--text-muted)" }}>No hay movimientos este mes.</p>}
      {byDay.map(([day, list]) => (
        <section key={day} className="rounded-2xl overflow-hidden" style={card}>
          <p className="px-4 pt-3 pb-1 text-[11px] font-bold capitalize" style={{ color: "var(--text-muted)" }}>
            {new Date(`${day}T12:00:00`).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" })}
          </p>
          {list.map(m => {
            const c = m.category_id ? cats.get(m.category_id) : undefined;
            return (
              <button key={m.movement_id} onClick={() => setEditing(m)} className="w-full px-4 py-2.5 flex items-center gap-3 text-left row-hover">
                <span className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                  style={{ background: "var(--surface-2)", color: c ? (c.kind === "ingreso" ? "#00C950" : accents.hl) : "var(--text-muted)" }}>
                  <CategoryIcon icon={c?.icon ?? "CircleHelp"} size={15} />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm truncate" style={{ color: "var(--text-primary)" }}>{m.concept}</p>
                  <p className="text-[11px] truncate" style={{ color: c ? "var(--text-muted)" : accents.hl }}>
                    {c?.name ?? "Sin categoría"} · {accs.get(m.account_id)?.name ?? "?"}{setup.members.length > 1 && ` · ${m.paid_by}`}
                  </p>
                </div>
                <span className="text-sm font-black tabular-nums" style={{ color: m.amount > 0 ? "#00C950" : "var(--text-primary)" }}>
                  {m.amount > 0 ? "+" : ""}{euros(m.amount)}
                </span>
              </button>
            );
          })}
        </section>
      ))}

      {editing && <MovementSheet value={editing} setup={setup} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </main>
  );
}

function MovementSheet({ value, setup, onClose, onSaved }: {
  value: Partial<Movement>; setup: Setup; onClose: () => void; onSaved: () => void;
}) {
  const [isIncome, setIsIncome] = useState((value.amount ?? -1) > 0);
  const [amount, setAmount] = useState(value.amount != null ? String(Math.abs(value.amount)).replace(".", ",") : "");
  const [concept, setConcept] = useState(value.concept ?? "");
  const [date, setDate] = useState(value.date ?? localDate());
  const [accountId, setAccountId] = useState(value.account_id ?? setup.accounts[0]?.account_id ?? "");
  const [categoryId, setCategoryId] = useState(value.category_id ?? "");
  const [paidBy, setPaidBy] = useState(value.paid_by ?? setup.me);
  const [note, setNote] = useState(value.note ?? "");
  const [saving, setSaving] = useState(false);
  const isNew = !value.movement_id;
  const options = setup.categories.filter(c => (isIncome ? c.kind !== "gasto" : c.kind !== "ingreso"));
  const n = parseEuros(amount);

  async function save() {
    if (n == null || n === 0) return;
    setSaving(true);
    try {
      await financeApi.saveMovement(value.movement_id ?? newId("mov_"), {
        account_id: accountId, date, amount: isIncome ? Math.abs(n) : -Math.abs(n), concept,
        category_id: categoryId || null, paid_by: paidBy, note: note || null,
      });
      toast.success(isNew ? "Movimiento apuntado" : "Movimiento guardado");
      onSaved();
    } catch (e) {
      toast.error(e instanceof ValidationError ? e.message : "No se pudo guardar");
      setSaving(false);
    }
  }

  async function remove() {
    try { await financeApi.deleteMovement(value.movement_id!); toast.success("Movimiento borrado"); onSaved(); }
    catch { toast.error("No se pudo borrar"); }
  }

  return (
    <Sheet title={isNew ? "Nuevo movimiento" : "Editar movimiento"} onClose={onClose}>
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl" style={{ background: "var(--surface-2)" }}>
        {[false, true].map(inc => (
          <button key={String(inc)} onClick={() => { setIsIncome(inc); setCategoryId(""); }} className="py-2 rounded-lg text-sm font-bold"
            style={isIncome === inc ? { background: "var(--surface)", color: inc ? "#00C950" : "var(--c-hl2)" } : { color: "var(--text-muted)" }}>
            {inc ? "Ingreso" : "Gasto"}
          </button>
        ))}
      </div>
      <div className="rounded-2xl p-3 text-center" style={{ background: "var(--surface-2)" }}>
        <input value={amount} onChange={e => setAmount(e.target.value)} inputMode="none" placeholder="0,00" aria-label="Importe en euros"
          className="w-full bg-transparent text-center text-4xl font-black outline-none tabular-nums"
          style={{ color: isIncome ? "#00C950" : "var(--text-primary)" }} />
        <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>euros</p>
      </div>
      <Keypad value={amount} onChange={setAmount} />
      <Field label="Concepto"><input value={concept} onChange={e => setConcept(e.target.value)} placeholder="Mercadona" className={inputClass} style={inputStyle} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Fecha"><input type="date" value={date} onChange={e => setDate(e.target.value)} className={inputClass} style={inputStyle} /></Field>
        <Field label="Cuenta">
          <select value={accountId} onChange={e => setAccountId(e.target.value)} className={inputClass} style={inputStyle}>
            {setup.accounts.filter(a => !a.archived || a.account_id === accountId).map(a => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}
          </select>
        </Field>
      </div>
      <div className="space-y-1">
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>Categoría</p>
        <div className="grid grid-cols-4 gap-2">
          {options.map(c => {
            const on = categoryId === c.category_id;
            return (
              <button key={c.category_id} type="button" onClick={() => setCategoryId(on ? "" : c.category_id)}
                className="rounded-2xl py-2 px-1 flex flex-col items-center gap-1 text-[10px] font-semibold leading-tight text-center active:scale-95 transition-transform"
                style={{ background: on ? "var(--c-active-bg)" : "var(--surface-2)", border: `1px solid ${on ? "var(--c-active-brd)" : "transparent"}`,
                  color: on ? "var(--text-primary)" : "var(--text-muted)" }}>
                <span style={{ color: on ? "var(--c-hl)" : "var(--text-muted)" }}><CategoryIcon icon={c.icon} size={20} /></span>
                <span className="line-clamp-2">{c.name}</span>
              </button>
            );
          })}
        </div>
      </div>
      {setup.members.length > 1 && (
        <Field label="Quién lo pagó">
          <select value={paidBy} onChange={e => setPaidBy(e.target.value)} className={inputClass} style={inputStyle}>
            {setup.members.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        </Field>
      )}
      <Field label="Nota (opcional)"><input value={note} onChange={e => setNote(e.target.value)} className={inputClass} style={inputStyle} /></Field>
      <Actions onCancel={onClose} onSave={save} saving={saving} disabled={!concept.trim() || !n || !accountId}
        onDelete={isNew ? undefined : remove} />
    </Sheet>
  );
}

/** On-screen number pad (the phone keyboard stays closed while typing the amount). */
function Keypad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const press = (k: string) => {
    if (k === "⌫") return onChange(value.slice(0, -1));
    if (k === ",") return value.includes(",") ? undefined : onChange((value || "0") + ",");
    const [, dec] = value.split(",");
    if (dec !== undefined && dec.length >= 2) return;
    onChange(value === "0" ? k : value + k);
  };
  return (
    <div className="grid grid-cols-3 gap-2">
      {["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "⌫"].map(k => (
        <button key={k} type="button" onClick={() => press(k)}
          className="py-3 rounded-2xl text-xl font-black active:scale-95 transition-transform"
          style={{ background: "var(--surface-2)", color: "var(--text-primary)" }} aria-label={k === "⌫" ? "Borrar" : k}>{k}</button>
      ))}
    </div>
  );
}
