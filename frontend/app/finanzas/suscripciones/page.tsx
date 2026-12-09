"use client";
// Subscriptions and fixed charges: name, amount, how often, next date → fixed monthly cost.
import { useCallback, useEffect, useState } from "react";
import { CalendarClock, Plus, Repeat } from "lucide-react";
import { toast } from "sonner";
import LoadingScreen from "@/components/LoadingScreen";
import { AnimatedEuros } from "@/components/finance/ui";
import { Actions, Field, Sheet, inputClass, inputStyle } from "@/components/finance/Sheet";
import { useTheme } from "@/lib/theme";
import { newId, ValidationError } from "@/lib/training";
import { PERIOD_LABEL, Period, Setup, Subscription, euros, financeApi, localDate, parseEuros } from "@/lib/finance";

const card = { background: "var(--surface)", border: "1px solid var(--border-col)" };

export default function SuscripcionesPage() {
  const { accents } = useTheme();
  const [subs, setSubs] = useState<Subscription[] | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [editing, setEditing] = useState<Partial<Subscription> | null>(null);

  const load = useCallback(() => {
    financeApi.subscriptions().then(setSubs).catch(() => toast.error("No se pudieron cargar"));
  }, []);
  useEffect(() => { load(); financeApi.setup().then(setSetup).catch(() => {}); }, [load]);
  if (!subs) return <LoadingScreen color={accents.hl} />;

  const active = subs.filter(s => s.active);
  const monthly = active.reduce((t, s) => t + s.monthly, 0);

  return (
    <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[9px] tracking-[0.3em] font-semibold uppercase" style={{ color: accents.hl }}>Finanzas</p>
          <h1 className="text-xl font-black" style={{ color: "var(--text-primary)" }}>Suscripciones y fijos</h1>
        </div>
        <button onClick={() => setEditing({ period: "mensual", next_date: localDate(), active: true })}
          className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl" style={{ background: accents.main, color: "#fff" }}>
          <Plus size={14} /> Nueva
        </button>
      </div>

      <div className="rounded-2xl p-5 lift" style={{ ...card, background: `linear-gradient(140deg, ${accents.main}33, var(--surface) 70%)` }}>
        <p className="text-[9px] uppercase tracking-widest" style={{ color: "var(--text-muted)" }}>Gasto fijo al mes</p>
        <AnimatedEuros value={monthly} decimals className="text-3xl font-black tabular-nums block" style={{ color: "var(--text-primary)" }} />
        <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
          {active.length} activa(s) · {euros(monthly * 12, false)} al año. Las anuales y trimestrales cuentan su parte de cada mes.
        </p>
      </div>

      {subs.length === 0 && (
        <p className="text-sm text-center py-6" style={{ color: "var(--text-muted)" }}>
          Apunta lo que se cobra solo: Netflix, Spotify, el gimnasio, el seguro del coche, la cuota de un préstamo…
        </p>
      )}
      <section className="rounded-2xl overflow-hidden" style={card}>
        {subs.map((s, i) => (
          <button key={s.sub_id} onClick={() => setEditing(s)} className="w-full px-4 py-3 flex items-center gap-3 text-left row-hover"
            style={{ borderTop: i ? "1px solid var(--border-col)" : undefined, opacity: s.active ? 1 : 0.45 }}>
            <span className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: "var(--surface-2)", color: accents.light }}>
              <Repeat size={16} />
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold truncate" style={{ color: "var(--text-primary)" }}>{s.name}{!s.active && " (pausada)"}</p>
              <p className="text-[11px] flex items-center gap-1" style={{ color: "var(--text-muted)" }}>
                <CalendarClock size={11} /> {new Date(`${s.next_date}T12:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}
                · {PERIOD_LABEL[s.period].toLowerCase()}
              </p>
            </div>
            <div className="text-right">
              <p className="text-sm font-black tabular-nums" style={{ color: "var(--text-primary)" }}>{euros(s.amount)}</p>
              {s.period !== "mensual" && <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>{euros(s.monthly)}/mes</p>}
            </div>
          </button>
        ))}
      </section>

      {editing && <SubscriptionSheet value={editing} setup={setup} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </main>
  );
}

function SubscriptionSheet({ value, setup, onClose, onSaved }: {
  value: Partial<Subscription>; setup: Setup | null; onClose: () => void; onSaved: () => void;
}) {
  const [name, setName] = useState(value.name ?? "");
  const [amount, setAmount] = useState(value.amount != null ? String(value.amount).replace(".", ",") : "");
  const [period, setPeriod] = useState<Period>(value.period ?? "mensual");
  const [nextDate, setNextDate] = useState(value.next_date ?? localDate());
  const [accountId, setAccountId] = useState(value.account_id ?? "");
  const [active, setActive] = useState(value.active ?? true);
  const [saving, setSaving] = useState(false);
  const isNew = !value.sub_id;
  const n = parseEuros(amount);

  async function save() {
    setSaving(true);
    try {
      await financeApi.saveSubscription(value.sub_id ?? newId("sub_"), {
        name, amount: n ?? 0, period, next_date: nextDate, account_id: accountId || null,
        category_id: value.category_id ?? "suscripciones", active,
      });
      toast.success(isNew ? `«${name}» añadida` : "Guardada");
      onSaved();
    } catch (e) { toast.error(e instanceof ValidationError ? e.message : "No se pudo guardar"); setSaving(false); }
  }

  async function remove() {
    try { await financeApi.deleteSubscription(value.sub_id!); toast.success("Borrada"); onSaved(); }
    catch { toast.error("No se pudo borrar"); }
  }

  return (
    <Sheet title={isNew ? "Nueva suscripción" : "Editar suscripción"} onClose={onClose}>
      <Field label="Nombre"><input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="Netflix" className={inputClass} style={inputStyle} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Importe (€)"><input value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal" placeholder="12,99" className={inputClass} style={inputStyle} /></Field>
        <Field label="Cada cuánto">
          <select value={period} onChange={e => setPeriod(e.target.value as Period)} className={inputClass} style={inputStyle}>
            {Object.entries(PERIOD_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Próximo cobro"><input type="date" value={nextDate} onChange={e => setNextDate(e.target.value)} className={inputClass} style={inputStyle} /></Field>
      {setup && setup.accounts.length > 0 && (
        <Field label="Cuenta donde se cobra (opcional)">
          <select value={accountId} onChange={e => setAccountId(e.target.value)} className={inputClass} style={inputStyle}>
            <option value="">—</option>
            {setup.accounts.map(a => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}
          </select>
        </Field>
      )}
      <label className="flex items-center gap-2 text-sm" style={{ color: "var(--text-primary)" }}>
        <input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} /> Activa (desmárcala si la pausas)
      </label>
      <Actions onCancel={onClose} onSave={save} saving={saving} disabled={!name.trim() || !n} onDelete={isNew ? undefined : remove} />
    </Sheet>
  );
}
