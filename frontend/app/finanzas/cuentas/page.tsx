"use client";
// Accounts (with balance), categories with monthly budget, and who shares the household.
import { useCallback, useEffect, useState } from "react";
import { Landmark, Pencil, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import LoadingScreen from "@/components/LoadingScreen";
import { CATEGORY_ICONS, CategoryIcon } from "@/components/finance/ui";
import { Actions, Field, Sheet, inputClass, inputStyle } from "@/components/finance/Sheet";
import { useTheme } from "@/lib/theme";
import { newId, ValidationError } from "@/lib/training";
import {
  ACCOUNT_KIND_LABEL, Account, AccountKind, Category, CategoryKind, Setup, euros, financeApi, parseEuros,
} from "@/lib/finance";

const card = { background: "var(--surface)", border: "1px solid var(--border-col)" };
const fail = (e: unknown) => toast.error(e instanceof ValidationError ? e.message : "No se pudo guardar", { description: e instanceof ValidationError ? undefined : "¿Hay conexión?" });

export default function CuentasPage() {
  const { accents } = useTheme();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [account, setAccount] = useState<Partial<Account> | null>(null);
  const [category, setCategory] = useState<Partial<Category> | null>(null);

  const load = useCallback(() => financeApi.setup().then(setSetup).catch(fail), []);
  useEffect(() => { load(); }, [load]);
  if (!setup) return <LoadingScreen color={accents.hl} />;

  const active = setup.accounts.filter(a => !a.archived);
  const archived = setup.accounts.filter(a => a.archived);

  return (
    <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
      <div>
        <p className="text-[9px] tracking-[0.3em] font-semibold uppercase" style={{ color: accents.hl }}>Finanzas</p>
        <h1 className="text-xl font-black" style={{ color: "var(--text-primary)" }}>Cuentas y categorías</h1>
      </div>

      {/* accounts */}
      <section className="rounded-2xl overflow-hidden" style={card}>
        <div className="px-4 py-3 flex items-center justify-between">
          <p className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>Cuentas</p>
          <button onClick={() => setAccount({ kind: "corriente", owner: "comun", initial_balance: 0 })}
            className="flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-xl" style={{ background: "var(--surface-2)", color: accents.hl }}>
            <Plus size={14} /> Nueva
          </button>
        </div>
        {active.length === 0 && <p className="px-4 pb-4 text-sm" style={{ color: "var(--text-muted)" }}>Crea la primera: por ejemplo «Cuenta nómina» o «Efectivo».</p>}
        {[...active, ...archived].map(a => (
          <button key={a.account_id} onClick={() => setAccount(a)} className="w-full px-4 py-3 flex items-center gap-3 text-left row-hover"
            style={{ borderTop: "1px solid var(--border-col)", opacity: a.archived ? 0.5 : 1 }}>
            <Landmark size={16} style={{ color: accents.light }} />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold truncate" style={{ color: "var(--text-primary)" }}>{a.name}{a.archived && " (archivada)"}</p>
              <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                {ACCOUNT_KIND_LABEL[a.kind]} · {a.owner === "comun" ? "Común" : a.owner}
              </p>
            </div>
            <span className="text-sm font-black tabular-nums" style={{ color: a.balance < 0 ? "#FF3B30" : a.balance > 0 ? "#00C950" : "var(--text-primary)" }}>{euros(a.balance)}</span>
            <Pencil size={13} style={{ color: "var(--text-muted)" }} />
          </button>
        ))}
      </section>

      {/* categories */}
      <section id="categorias" className="rounded-2xl overflow-hidden" style={card}>
        <div className="px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>Categorías</p>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>Pon un presupuesto al mes y el resumen te avisará al pasarte.</p>
          </div>
          <button onClick={() => setCategory({ kind: "gasto", icon: "Tag" })}
            className="flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-xl" style={{ background: "var(--surface-2)", color: accents.hl }}>
            <Plus size={14} /> Nueva
          </button>
        </div>
        {setup.categories.map(c => (
          <button key={c.category_id} onClick={() => setCategory(c)} className="w-full px-4 py-2.5 flex items-center gap-3 text-left row-hover"
            style={{ borderTop: "1px solid var(--border-col)" }}>
            <span style={{ color: c.kind === "ingreso" ? "#00C950" : c.kind === "traspaso" ? "var(--text-muted)" : accents.hl }}>
              <CategoryIcon icon={c.icon} />
            </span>
            <span className="flex-1 text-sm" style={{ color: "var(--text-primary)" }}>{c.name}</span>
            <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              {c.kind === "gasto" ? (c.budget_monthly ? `${euros(c.budget_monthly, false)}/mes` : "sin presupuesto") : c.kind}
            </span>
          </button>
        ))}
      </section>

      {/* household */}
      <section className="rounded-2xl p-4 space-y-2" style={card}>
        <p className="text-sm font-bold flex items-center gap-2" style={{ color: "var(--text-primary)" }}><Users size={16} /> Quién comparte estas finanzas</p>
        <p className="text-sm" style={{ color: "var(--text-primary)" }}>{setup.members.join(" · ")}</p>
        <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
          Para añadir a tu pareja: crea su usuario y en el servidor ejecuta
          <code className="mx-1 px-1 rounded" style={{ background: "var(--surface-2)" }}>python -m scripts.finance_household link &lt;su_usuario&gt; {setup.me}</code>.
          Veréis las mismas cuentas, y cada gasto guarda quién lo pagó.
        </p>
      </section>

      {account && <AccountSheet value={account} members={setup.members} onClose={() => setAccount(null)} onSaved={() => { setAccount(null); load(); }} />}
      {category && <CategorySheet value={category} onClose={() => setCategory(null)} onSaved={() => { setCategory(null); load(); }} />}
    </main>
  );
}

function AccountSheet({ value, members, onClose, onSaved }: {
  value: Partial<Account>; members: string[]; onClose: () => void; onSaved: () => void;
}) {
  const [name, setName] = useState(value.name ?? "");
  const [kind, setKind] = useState<AccountKind>(value.kind ?? "corriente");
  const [owner, setOwner] = useState(value.owner ?? "comun");
  const [initial, setInitial] = useState(String(value.initial_balance ?? 0).replace(".", ","));
  const [archived, setArchived] = useState(!!value.archived);
  const [saving, setSaving] = useState(false);
  const isNew = !value.account_id;

  async function save() {
    setSaving(true);
    try {
      await financeApi.saveAccount(value.account_id ?? newId("acc_"), {
        name, kind, owner, initial_balance: parseEuros(initial) ?? 0, position: value.position ?? 0, archived,
      });
      toast.success(isNew ? `Cuenta «${name}» creada` : "Cuenta guardada");
      onSaved();
    } catch (e) { fail(e); setSaving(false); }
  }

  async function remove() {
    try { await financeApi.deleteAccount(value.account_id!); toast.success("Cuenta borrada"); onSaved(); }
    catch (e) { fail(e); }
  }

  return (
    <Sheet title={isNew ? "Nueva cuenta" : "Editar cuenta"} onClose={onClose}>
      <Field label="Nombre"><input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="Cuenta nómina" className={inputClass} style={inputStyle} /></Field>
      <Field label="Tipo">
        <select value={kind} onChange={e => setKind(e.target.value as AccountKind)} className={inputClass} style={inputStyle}>
          {Object.entries(ACCOUNT_KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Field>
      <Field label="De quién es">
        <select value={owner} onChange={e => setOwner(e.target.value)} className={inputClass} style={inputStyle}>
          <option value="comun">Común</option>
          {members.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
      </Field>
      <Field label="Saldo al empezar a usar la app (€)">
        <input value={initial} onChange={e => setInitial(e.target.value)} inputMode="decimal" className={inputClass} style={inputStyle} />
      </Field>
      {!isNew && (
        <label className="flex items-center gap-2 text-sm" style={{ color: "var(--text-primary)" }}>
          <input type="checkbox" checked={archived} onChange={e => setArchived(e.target.checked)} /> Archivada (ya no se usa)
        </label>
      )}
      <Actions onCancel={onClose} onSave={save} saving={saving} disabled={!name.trim()} onDelete={isNew ? undefined : remove} />
    </Sheet>
  );
}

function CategorySheet({ value, onClose, onSaved }: { value: Partial<Category>; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(value.name ?? "");
  const [kind, setKind] = useState<CategoryKind>(value.kind ?? "gasto");
  const [icon, setIcon] = useState(value.icon ?? "Tag");
  const [budget, setBudget] = useState(value.budget_monthly != null ? String(value.budget_monthly).replace(".", ",") : "");
  const [saving, setSaving] = useState(false);
  const isNew = !value.category_id;

  async function save() {
    setSaving(true);
    try {
      await financeApi.saveCategory(value.category_id ?? newId("cat_"), {
        name, kind, icon, budget_monthly: kind === "gasto" ? parseEuros(budget) : null, position: value.position ?? 99,
      });
      toast.success("Categoría guardada");
      onSaved();
    } catch (e) { fail(e); setSaving(false); }
  }

  async function remove() {
    try { await financeApi.deleteCategory(value.category_id!); toast.success("Categoría borrada"); onSaved(); }
    catch (e) { fail(e); }
  }

  return (
    <Sheet title={isNew ? "Nueva categoría" : "Editar categoría"} onClose={onClose}>
      <Field label="Nombre"><input autoFocus value={name} onChange={e => setName(e.target.value)} className={inputClass} style={inputStyle} /></Field>
      <Field label="Tipo">
        <select value={kind} onChange={e => setKind(e.target.value as CategoryKind)} className={inputClass} style={inputStyle}>
          <option value="gasto">Gasto</option><option value="ingreso">Ingreso</option><option value="traspaso">Traspaso entre cuentas (no cuenta como gasto)</option>
        </select>
      </Field>
      <Field label="Icono">
        <div className="flex flex-wrap gap-1.5">
          {Object.keys(CATEGORY_ICONS).map(k => (
            <button key={k} onClick={() => setIcon(k)} className="w-9 h-9 rounded-lg flex items-center justify-center"
              style={icon === k ? { background: "var(--c-main)", color: "#fff" } : { background: "var(--surface-2)", color: "var(--text-muted)" }}>
              <CategoryIcon icon={k} />
            </button>
          ))}
        </div>
      </Field>
      {kind === "gasto" && (
        <Field label="Presupuesto al mes (€, opcional)">
          <input value={budget} onChange={e => setBudget(e.target.value)} inputMode="decimal" placeholder="Sin presupuesto" className={inputClass} style={inputStyle} />
        </Field>
      )}
      <Actions onCancel={onClose} onSave={save} saving={saving} disabled={!name.trim()} onDelete={isNew ? undefined : remove} />
    </Sheet>
  );
}
