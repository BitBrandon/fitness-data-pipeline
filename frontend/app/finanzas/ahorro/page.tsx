"use client";
// Savings goals with a liquid progress bar and a quick "add money" button.
import { useCallback, useEffect, useState } from "react";
import { PiggyBank, Plus, Target } from "lucide-react";
import { toast } from "sonner";
import { motion } from "motion/react";
import LoadingScreen from "@/components/LoadingScreen";
import { AnimatedEuros, LiquidBar } from "@/components/finance/ui";
import { Actions, Field, Sheet, inputClass, inputStyle } from "@/components/finance/Sheet";
import { useTheme } from "@/lib/theme";
import { newId, ValidationError } from "@/lib/training";
import { Goal, euros, financeApi, parseEuros } from "@/lib/finance";

const card = { background: "var(--surface)", border: "1px solid var(--border-col)" };

export default function AhorroPage() {
  const { accents } = useTheme();
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [editing, setEditing] = useState<Partial<Goal> | null>(null);
  const [adding, setAdding] = useState<Goal | null>(null);

  const load = useCallback(() => { financeApi.goals().then(setGoals).catch(() => toast.error("No se pudieron cargar")); }, []);
  useEffect(() => { load(); }, [load]);
  if (!goals) return <LoadingScreen color={accents.hl} />;

  const saved = goals.reduce((t, g) => t + g.saved, 0);
  const target = goals.reduce((t, g) => t + g.target, 0);

  return (
    <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[9px] tracking-[0.3em] font-semibold uppercase" style={{ color: accents.hl }}>Finanzas</p>
          <h1 className="text-xl font-black" style={{ color: "var(--text-primary)" }}>Ahorro</h1>
        </div>
        <button onClick={() => setEditing({ saved: 0 })} className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl"
          style={{ background: accents.main, color: "#fff" }}><Plus size={14} /> Objetivo</button>
      </div>

      {goals.length > 0 && (
        <div className="rounded-2xl p-5 space-y-2 lift" style={{ ...card, background: `linear-gradient(140deg, ${accents.main}33, var(--surface) 70%)` }}>
          <p className="text-[9px] uppercase tracking-widest" style={{ color: "var(--text-muted)" }}>Ahorrado para tus objetivos</p>
          <AnimatedEuros value={saved} className="text-3xl font-black tabular-nums block" style={{ color: "var(--text-primary)" }} />
          <LiquidBar value={saved} max={target} color={accents.hl} over={accents.hl} height={12} />
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>de {euros(target, false)} entre todos · {Math.round((saved / Math.max(target, 1)) * 100)}%</p>
        </div>
      )}

      {goals.length === 0 && (
        <div className="text-center py-10 space-y-2">
          <PiggyBank className="mx-auto" size={36} style={{ color: accents.hl }} />
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>Crea un objetivo («PC nuevo», «Viaje», «Colchón de emergencia») y ve sumando lo que apartes.</p>
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-3">
        {goals.map((g, i) => {
          const pct = Math.round((g.saved / g.target) * 100);
          const left = Math.max(g.target - g.saved, 0);
          const monthsLeft = g.deadline ? Math.max(1, Math.round((new Date(`${g.deadline}T12:00:00`).getTime() - Date.now()) / (30.4 * 864e5))) : null;
          return (
            <motion.div key={g.goal_id} className="rounded-2xl p-4 space-y-3 lift" style={card}
              initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }}>
              <button onClick={() => setEditing(g)} className="w-full text-left">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-black flex items-center gap-1.5" style={{ color: "var(--text-primary)" }}>
                    <Target size={14} style={{ color: accents.hl }} /> {g.name}
                  </p>
                  <span className="text-xs font-bold" style={{ color: pct >= 100 ? "#00C950" : accents.hl }}>{pct}%</span>
                </div>
                <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
                  {euros(g.saved, false)} de {euros(g.target, false)}
                  {left > 0 && monthsLeft && ` · ${euros(left / monthsLeft, false)}/mes para llegar a tiempo`}
                  {pct >= 100 && " · ¡conseguido!"}
                </p>
              </button>
              <LiquidBar value={g.saved} max={g.target} color={accents.hl} over="#00C950" height={12} />
              <button onClick={() => setAdding(g)} className="w-full py-2 rounded-xl text-xs font-bold" style={{ background: "var(--surface-2)", color: accents.hl }}>
                + Aportar
              </button>
            </motion.div>
          );
        })}
      </div>

      {editing && <GoalSheet value={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      {adding && <AddMoneySheet goal={adding} onClose={() => setAdding(null)} onSaved={() => { setAdding(null); load(); }} />}
    </main>
  );
}

function GoalSheet({ value, onClose, onSaved }: { value: Partial<Goal>; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(value.name ?? "");
  const [target, setTarget] = useState(value.target != null ? String(value.target).replace(".", ",") : "");
  const [saved, setSaved] = useState(String(value.saved ?? 0).replace(".", ","));
  const [deadline, setDeadline] = useState(value.deadline ?? "");
  const [saving, setSaving] = useState(false);
  const isNew = !value.goal_id;

  async function save() {
    setSaving(true);
    try {
      await financeApi.saveGoal(value.goal_id ?? newId("goal_"), {
        name, target: parseEuros(target) ?? 0, saved: parseEuros(saved) ?? 0, deadline: deadline || null, position: value.position ?? 0,
      });
      toast.success(isNew ? `Objetivo «${name}» creado` : "Objetivo guardado");
      onSaved();
    } catch (e) { toast.error(e instanceof ValidationError ? e.message : "No se pudo guardar"); setSaving(false); }
  }

  async function remove() {
    try { await financeApi.deleteGoal(value.goal_id!); toast.success("Objetivo borrado"); onSaved(); }
    catch { toast.error("No se pudo borrar"); }
  }

  return (
    <Sheet title={isNew ? "Nuevo objetivo" : "Editar objetivo"} onClose={onClose}>
      <Field label="Nombre"><input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="PC nuevo" className={inputClass} style={inputStyle} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Objetivo (€)"><input value={target} onChange={e => setTarget(e.target.value)} inputMode="decimal" placeholder="2.700" className={inputClass} style={inputStyle} /></Field>
        <Field label="Ya ahorrado (€)"><input value={saved} onChange={e => setSaved(e.target.value)} inputMode="decimal" className={inputClass} style={inputStyle} /></Field>
      </div>
      <Field label="Para cuándo (opcional)"><input type="date" value={deadline} onChange={e => setDeadline(e.target.value)} className={inputClass} style={inputStyle} /></Field>
      <Actions onCancel={onClose} onSave={save} saving={saving} disabled={!name.trim() || !parseEuros(target)} onDelete={isNew ? undefined : remove} />
    </Sheet>
  );
}

function AddMoneySheet({ goal, onClose, onSaved }: { goal: Goal; onClose: () => void; onSaved: () => void }) {
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const n = parseEuros(amount);

  async function save() {
    if (n == null) return;
    setSaving(true);
    try {
      await financeApi.saveGoal(goal.goal_id, { ...goal, saved: Math.max(0, goal.saved + n) });
      toast.success(n >= 0 ? `+${euros(n)} para «${goal.name}»` : `${euros(n)} de «${goal.name}»`);
      onSaved();
    } catch { toast.error("No se pudo guardar"); setSaving(false); }
  }

  return (
    <Sheet title={`Aportar a «${goal.name}»`} onClose={onClose}>
      <Field label="Cantidad (€). En negativo si sacas dinero.">
        <input autoFocus value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal" placeholder="100"
          onKeyDown={e => e.key === "Enter" && save()} className={inputClass + " text-2xl font-black"} style={inputStyle} />
      </Field>
      <div className="flex gap-2">
        {[25, 50, 100, 200].map(v => (
          <button key={v} onClick={() => setAmount(String(v))} className="flex-1 py-2 rounded-xl text-sm font-bold" style={inputStyle}>+{v}</button>
        ))}
      </div>
      <Actions onCancel={onClose} onSave={save} saving={saving} disabled={!n} saveLabel="Aportar" />
    </Sheet>
  );
}
