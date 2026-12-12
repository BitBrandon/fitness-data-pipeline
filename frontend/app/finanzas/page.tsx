"use client";
// Monster Finanzas home: balance, this month vs last, fixed costs, savings, categories, goals.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowDownRight, ArrowUpRight, CalendarClock, FileUp, Landmark, Loader2, Plus, Send, Sparkles } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import LoadingScreen from "@/components/LoadingScreen";
import MonsterScene from "@/components/launcher/MonsterScenes";
import { AnimatedEuros, CategoryIcon, Donut, LiquidBar, ReplayOnHover, Ring, chartColors } from "@/components/finance/ui";
import { useTheme } from "@/lib/theme";
import { Dashboard, Movement, PERIOD_LABEL, Setup, advisorApi, euros, financeApi, monthName } from "@/lib/finance";

const EASE = [0.22, 1, 0.36, 1] as const;
const card = { background: "var(--surface)", border: "1px solid var(--border-col)" };
// money colours: green when it is good, red when it is in the red (bright enough to read on the magenta hero)
const GREEN = "#5CFFA0", RED = "#FF8A80";
const tooltip = { background: "var(--tooltip-bg)", border: "1px solid var(--border-col)", borderRadius: 12, fontSize: 12, color: "var(--tooltip-text)" };

function Section({ title, action, children, delay = 0 }: { title: string; action?: React.ReactNode; children: React.ReactNode; delay?: number }) {
  return (
    <motion.section className="rounded-2xl p-4 space-y-3 lift" style={card}
      initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.5, ease: EASE }}>
      <div className="flex items-center justify-between">
        <p className="text-[9px] uppercase tracking-[0.25em] font-semibold" style={{ color: "var(--text-muted)" }}>{title}</p>
        {action}
      </div>
      {children}
    </motion.section>
  );
}

/** Money advisor: one tap for an analysis of the month, or ask anything about your numbers. */
function Advisor() {
  const { accents } = useTheme();
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function run(call: () => Promise<{ response: string }>) {
    setLoading(true); setError("");
    try { setAnswer((await call()).response); } catch { setError("El asesor no ha podido responder ahora mismo."); }
    finally { setLoading(false); }
  }
  return (
    <Section title="Asesor de dinero" delay={0.15}>
      <button onClick={() => run(advisorApi.insights)} disabled={loading}
        className="w-full py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
        style={{ background: "var(--surface-2)", color: "var(--text-primary)" }}>
        {loading ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} style={{ color: accents.hl }} />} Analizar mi mes
      </button>
      <div className="flex gap-2">
        <input value={text} onChange={e => setText(e.target.value)} placeholder="¿En qué puedo ahorrar?…" aria-label="Pregunta al asesor"
          onKeyDown={e => { if (e.key === "Enter" && text.trim() && !loading) { const q = text.trim(); setText(""); run(() => advisorApi.ask(q)); } }}
          className="flex-1 min-w-0 rounded-xl px-3 py-2.5 text-base outline-none" style={{ background: "var(--surface-2)", color: "var(--text-primary)", border: "1px solid var(--border-col)" }} />
        <button onClick={() => { const q = text.trim(); if (q) { setText(""); run(() => advisorApi.ask(q)); } }} disabled={!text.trim() || loading}
          className="px-3 rounded-xl disabled:opacity-40" style={{ background: accents.main, color: "#fff" }} aria-label="Preguntar"><Send size={16} /></button>
      </div>
      {error && <p className="text-xs" style={{ color: "#FF3B30" }}>{error}</p>}
      {answer && <p className="text-sm whitespace-pre-line leading-relaxed" style={{ color: "var(--text-primary)" }}>{answer.replace(/\*\*/g, "")}</p>}
    </Section>
  );
}

export default function FinanzasHome() {
  const { accents } = useTheme();
  const [d, setD] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");

  const [setup, setSetup] = useState<Setup | null>(null);
  const [moves, setMoves] = useState<Movement[]>([]);
  const [pickedDay, setPickedDay] = useState<string | null>(null);

  useEffect(() => {
    financeApi.dashboard().then(dash => {
      setD(dash);
      const [y, m] = dash.today.split("-").map(Number);
      const last = new Date(y, m, 0).getDate();
      const ym = dash.today.slice(0, 7);
      financeApi.movements({ start: `${ym}-01`, end: `${ym}-${String(last).padStart(2, "0")}` }).then(setMoves).catch(() => {});
    }).catch(e => setError((e as Error).message));
    financeApi.setup().then(setSetup).catch(() => {});
  }, []);

  // spending per day of this month (transfers between accounts are not spending)
  const perDay = useMemo(() => {
    const transfer = new Set(setup?.categories.filter(c => c.kind === "traspaso").map(c => c.category_id));
    const out = new Map<string, number>();
    for (const m of moves) {
      if (m.amount >= 0 || (m.category_id && transfer.has(m.category_id))) continue;
      out.set(m.date, (out.get(m.date) ?? 0) - m.amount);
    }
    return out;
  }, [moves, setup]);

  if (error) return <p className="p-8 text-center text-sm" style={{ color: accents.hl2 }}>No se pudo cargar: {error}</p>;
  if (!d) return <LoadingScreen color={accents.hl} />;

  if (d.accounts.length === 0) {
    return (
      <main className="max-w-xl mx-auto px-4 py-12 text-center space-y-4">
        <Landmark className="mx-auto" size={42} style={{ color: accents.hl }} />
        <h1 className="text-2xl font-black" style={{ color: "var(--text-primary)" }}>Empecemos por tus cuentas</h1>
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>
          Crea las cuentas que queráis llevar (la del banco, la de ahorro, el efectivo…). Después podrás apuntar gastos a mano o
          importar el extracto del banco.
        </p>
        <Link href="/finanzas/cuentas" className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl text-sm font-black"
          style={{ background: accents.main, color: "#fff" }}><Plus size={16} /> Crear la primera cuenta</Link>
      </main>
    );
  }

  const { month, prev_month: prev } = d;
  const vsPrev = prev.spent_same_period > 0 ? Math.round(((month.spent - prev.spent_same_period) / prev.spent_same_period) * 100) : null;
  const [ty, tm, td] = d.today.split("-").map(Number);
  const monthLabel = new Date(`${d.today}T12:00:00`).toLocaleDateString("es-ES", { month: "long", year: "numeric" });
  const palette = chartColors(accents);
  const spentTotal = d.by_category.reduce((a, c) => a + c.spent, 0);
  const ranking = d.by_category.filter(c => c.spent > 0).sort((a, b) => b.spent - a.spent);
  const budgeted = d.by_category.filter(c => c.budget);
  const budgetTotal = budgeted.reduce((a, c) => a + (c.budget ?? 0), 0);
  const budgetSpent = budgeted.reduce((a, c) => a + c.spent, 0);
  const daysInMonth = new Date(ty, tm, 0).getDate();
  const daysLeft = daysInMonth - td + 1;
  const budgetPct = budgetTotal > 0 ? Math.round((budgetSpent / budgetTotal) * 100) : 0;
  const perDayAllowed = budgetTotal > 0 ? Math.max(budgetTotal - budgetSpent, 0) / daysLeft : 0;
  const cats = new Map(setup?.categories.map(c => [c.category_id, c]) ?? []);

  // calendar: Monday first
  const lead = (new Date(ty, tm - 1, 1).getDay() + 6) % 7;
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const dateOf = (day: number) => `${d.today.slice(0, 7)}-${String(day).padStart(2, "0")}`;
  const maxDay = Math.max(1, ...perDay.values());
  const dayKey = pickedDay ?? d.today;
  const dayMoves = moves.filter(m => m.date === dayKey);

  return (
    <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
      {/* hero: the month at a glance */}
      <motion.div className="rounded-3xl p-5 relative overflow-hidden"
        style={{ background: `radial-gradient(90% 120% at 100% 0%, ${accents.light}, transparent 60%), linear-gradient(135deg, ${accents.main}, ${accents.main}DD 60%, #1a0620)`, boxShadow: `0 18px 50px -18px ${accents.main}, inset 0 1px 0 rgba(255,255,255,0.18)`, color: "#fff" }}
        initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[10px] tracking-[0.3em] font-semibold uppercase capitalize opacity-80">{monthLabel}</p>
            <h1 className="text-lg font-black">{month.saved >= 0 ? "Ahorrado este mes" : "Este mes vas en negativo"}</h1>
          </div>
          <div className="flex gap-2">
            <Link href="/finanzas/importar" aria-label="Importar" className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: "rgba(255,255,255,0.18)" }}><FileUp size={16} /></Link>
            <Link href="/finanzas/movimientos?nuevo=1" className="flex items-center gap-1.5 text-xs font-black px-3 h-9 rounded-xl" style={{ background: "#fff", color: accents.main }}>
              <Plus size={14} /> Gasto</Link>
          </div>
        </div>
        <div className="flex items-end justify-between gap-3 mt-3">
          <div>
            <AnimatedEuros value={month.saved} className="text-5xl font-black tabular-nums block" style={{ color: month.saved < 0 ? RED : month.saved > 0 ? GREEN : "#fff", textShadow: "0 2px 14px rgba(0,0,0,0.35)" }} />
            <p className="text-[11px] mt-1 flex items-center gap-1 opacity-90">
              {vsPrev != null && (vsPrev > 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />)}
              {vsPrev == null ? "Sin datos del mes pasado" : `Gastas ${Math.abs(vsPrev)}% ${vsPrev > 0 ? "más" : "menos"} que el mes pasado a estas alturas`}
            </p>
          </div>
          <div className="absolute -right-8 top-16 opacity-30 pointer-events-none"><MonsterScene kind="finanzas" size={220} /></div>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-4">
          {([["Gastado", month.spent, month.spent > month.income ? RED : "#fff"], ["Ingresos", month.income, month.income > 0 ? GREEN : "#fff"],
            ["Saldo total", d.balance, d.balance < 0 ? RED : d.balance > 0 ? GREEN : "#fff"]] as [string, number, string][]).map(([label, v, color]) => (
            <div key={label} className="rounded-2xl px-3 py-2" style={{ background: "rgba(255,255,255,0.16)" }}>
              <p className="text-[10px] uppercase tracking-wider opacity-80">{label}</p>
              <p className="text-sm font-black tabular-nums" style={{ color }}>{euros(v, false)}</p>
            </div>
          ))}
        </div>
      </motion.div>

      {/* monthly budget */}
      <Section title="Presupuesto del mes" delay={0.1}
        action={<Link href="/finanzas/cuentas#categorias" className="text-[10px]" style={{ color: "var(--text-muted)" }}>Ajustar</Link>}>
        {budgetTotal > 0 ? (
          <>
            <div className="flex items-baseline justify-between">
              <p className="text-2xl font-black tabular-nums" style={{ color: budgetPct > 100 ? "#FF3B30" : "var(--text-primary)" }}>
                {euros(budgetSpent, false)} <span className="text-sm font-semibold" style={{ color: "var(--text-muted)" }}>de {euros(budgetTotal, false)}</span>
              </p>
              <span className="text-xs font-black px-2 py-1 rounded-full" style={{ background: "var(--surface-2)", color: budgetPct > 100 ? "#FF3B30" : accents.hl }}>{budgetPct}%</span>
            </div>
            <LiquidBar value={budgetSpent} max={budgetTotal} color={accents.main} over="#FF3B30" height={12} />
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Quedan {daysLeft} día{daysLeft !== 1 ? "s" : ""} · {budgetPct >= 100 ? "te has pasado del presupuesto" : `puedes gastar ${euros(perDayAllowed, false)} al día`}
            </p>
          </>
        ) : (
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            Pon un presupuesto mensual a tus categorías (Supermercado, Ocio…) y aquí verás cuánto te queda cada día.{" "}
            <Link href="/finanzas/cuentas#categorias" style={{ color: accents.hl }}>Configurarlo</Link>
          </p>
        )}
      </Section>

      <Advisor />

      {/* goals as cards */}
      {d.goals.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <p className="text-[9px] uppercase tracking-[0.25em] font-semibold" style={{ color: "var(--text-muted)" }}>Objetivos de ahorro</p>
            <Link href="/finanzas/ahorro" className="text-[10px]" style={{ color: "var(--text-muted)" }}>Ver todos</Link>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2 -mx-4 px-4 snap-x">
            {d.goals.map((g, i) => (
              <motion.div key={g.goal_id} className="snap-start shrink-0 w-44 rounded-2xl p-3 flex items-center gap-3 lift" style={card}
                initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + i * 0.06 }}>
                <Ring value={g.saved} max={g.target} color={palette[(i + 1) % palette.length]}>{Math.round(g.target > 0 ? (g.saved / g.target) * 100 : 0)}%</Ring>
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate" style={{ color: "var(--text-primary)" }}>{g.name}</p>
                  <p className="text-[11px] tabular-nums" style={{ color: "var(--text-muted)" }}>{euros(g.saved, false)} / {euros(g.target, false)}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {/* donut + ranking */}
      <Section title="En qué se va este mes" delay={0.2}
        action={<Link href="/finanzas/movimientos" className="text-[10px]" style={{ color: "var(--text-muted)" }}>Movimientos</Link>}>
        {ranking.length === 0 ? <p className="text-sm" style={{ color: "var(--text-muted)" }}>Aún no hay gastos este mes.</p> : (
          <>
            <Donut segments={ranking.map((c, i) => ({ key: c.category_id, value: c.spent, color: palette[i % palette.length] }))}>
              <p className="text-[10px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>Gastos totales</p>
              <AnimatedEuros value={spentTotal} className="text-xl font-black tabular-nums" style={{ color: "var(--text-primary)" }} />
            </Donut>
            <div className="space-y-2.5 pt-1">
              {ranking.map((c, i) => (
                <div key={c.category_id} className="flex items-center gap-3 text-sm row-hover rounded-xl px-1 py-0.5">
                  <span className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0" style={{ background: `${palette[i % palette.length]}33`, color: palette[i % palette.length] }}>
                    <CategoryIcon icon={c.icon} size={15} />
                  </span>
                  <span className="flex-1 truncate" style={{ color: "var(--text-primary)" }}>{c.name}</span>
                  <span className="text-xs tabular-nums" style={{ color: "var(--text-muted)" }}>{Math.round((c.spent / spentTotal) * 100)}%</span>
                  <span className="font-bold tabular-nums w-20 text-right" style={{ color: "var(--text-primary)" }}>{euros(c.spent, false)}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </Section>

      {/* calendar */}
      <Section title="Calendario de gastos" delay={0.25}>
        <div className="grid grid-cols-7 gap-1 text-center">
          {["L", "M", "X", "J", "V", "S", "D"].map(w => <span key={w} className="text-[10px] font-semibold" style={{ color: "var(--text-muted)" }}>{w}</span>)}
          {cells.map((day, i) => {
            if (day == null) return <span key={`e${i}`} />;
            const key = dateOf(day), v = perDay.get(key) ?? 0, isToday = key === d.today, picked = key === dayKey;
            return (
              <button key={key} onClick={() => setPickedDay(key)} className="rounded-xl py-1 flex flex-col items-center gap-0.5 transition-transform active:scale-90"
                style={{ background: picked ? "var(--c-active-bg)" : "transparent", border: `1px solid ${picked ? "var(--c-active-brd)" : "transparent"}` }}>
                <span className="text-[11px] font-semibold w-6 h-6 flex items-center justify-center rounded-full"
                  style={isToday ? { background: accents.main, color: "#fff" } : { color: "var(--text-primary)" }}>{day}</span>
                <span className="text-[9px] font-bold tabular-nums px-1 rounded min-h-[13px]"
                  style={v > 0 ? { background: `rgba(255,59,48,${0.15 + 0.5 * (v / maxDay)})`, color: "var(--text-primary)" } : { color: "transparent" }}>
                  {v > 0 ? Math.round(v) : "·"}
                </span>
              </button>
            );
          })}
        </div>
        <div className="pt-2 space-y-1.5" style={{ borderTop: "1px solid var(--border-col)" }}>
          <p className="text-[11px] font-semibold first-letter:uppercase" style={{ color: "var(--text-muted)" }}>
            {new Date(`${dayKey}T12:00:00`).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" })}
          </p>
          {dayMoves.length === 0 && <p className="text-sm" style={{ color: "var(--text-muted)" }}>Sin movimientos este día.</p>}
          {dayMoves.map(m => {
            const c = m.category_id ? cats.get(m.category_id) : null;
            return (
              <div key={m.movement_id} className="flex items-center gap-2 text-sm">
                <span style={{ color: accents.hl }}><CategoryIcon icon={c?.icon} size={15} /></span>
                <span className="flex-1 truncate" style={{ color: "var(--text-primary)" }}>{m.concept}</span>
                <span className="font-bold tabular-nums" style={{ color: m.amount < 0 ? "var(--text-primary)" : "#00C950" }}>{euros(m.amount)}</span>
              </div>
            );
          })}
        </div>
      </Section>

      {/* cumulative spending */}
      <Section title="Gasto acumulado · este mes frente al anterior" delay={0.3}>
        <ReplayOnHover className="h-48">
          {key => (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart key={key} data={d.daily} margin={{ top: 5, right: 5, left: -10, bottom: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 9, fill: "var(--chart-tick)" }} tickLine={false} axisLine={false} interval={4} />
                <YAxis tick={{ fontSize: 9, fill: "var(--chart-tick)" }} tickLine={false} axisLine={false} tickFormatter={v => `${v}€`} />
                <Tooltip contentStyle={tooltip} labelFormatter={l => `Día ${l}`}
                  formatter={(v, n) => [euros(Number(v)), n === "this" ? "Este mes" : "Mes anterior"]} />
                <Line dataKey="prev" stroke="var(--chart-tick)" strokeDasharray="4 4" dot={false} strokeWidth={1.5} animationDuration={900} />
                <Line dataKey="this" stroke={accents.main} dot={false} strokeWidth={3} animationDuration={1200} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </ReplayOnHover>
      </Section>

      {/* upcoming charges */}
      <Section title="Próximos cobros · 30 días" delay={0.35}
        action={<Link href="/finanzas/suscripciones" className="text-[10px]" style={{ color: "var(--text-muted)" }}>Suscripciones</Link>}>
        {d.upcoming.length === 0 && <p className="text-sm" style={{ color: "var(--text-muted)" }}>Nada en los próximos 30 días.</p>}
        {d.upcoming.map(s => (
          <div key={s.sub_id} className="flex items-center gap-2 text-sm">
            <CalendarClock size={14} style={{ color: accents.light }} />
            <span className="flex-1 truncate" style={{ color: "var(--text-primary)" }}>{s.name}</span>
            <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              {new Date(`${s.next_date}T12:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "short" })} · {PERIOD_LABEL[s.period].toLowerCase()}
            </span>
            <span className="font-bold tabular-nums" style={{ color: "var(--text-primary)" }}>{euros(s.amount)}</span>
          </div>
        ))}
        <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>Gasto fijo al mes: {euros(d.fixed_monthly, false)}</p>
      </Section>

      {/* 6 months */}
      <Section title="Últimos 6 meses · ingresos y gastos" delay={0.4}>
        <ReplayOnHover className="h-44">
          {key => (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart key={key} data={d.months.map(m => ({ ...m, label: monthName(m.month) }))} margin={{ top: 5, right: 0, left: -10, bottom: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--chart-tick)" }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 9, fill: "var(--chart-tick)" }} tickLine={false} axisLine={false} tickFormatter={v => `${Math.round(v / 100) / 10}k`} />
                <Tooltip cursor={{ fill: "rgba(128,128,128,0.15)" }} contentStyle={tooltip} formatter={(v, n) => [euros(Number(v), false), n === "income" ? "Ingresos" : "Gastos"]} />
                <Bar dataKey="income" fill="#00C950" radius={[4, 4, 0, 0]} animationDuration={900} />
                <Bar dataKey="spent" fill={accents.main} radius={[4, 4, 0, 0]} animationDuration={900} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ReplayOnHover>
      </Section>

      {/* accounts */}
      <Section title="Cuentas" delay={0.45}
        action={<Link href="/finanzas/cuentas" className="text-[10px]" style={{ color: "var(--text-muted)" }}>Gestionar</Link>}>
        {d.accounts.map(a => (
          <div key={a.account_id} className="flex items-center gap-2 text-sm">
            <Landmark size={14} style={{ color: "var(--text-muted)" }} />
            <span className="flex-1 truncate" style={{ color: "var(--text-primary)" }}>{a.name}</span>
            <span className="text-[11px] capitalize" style={{ color: "var(--text-muted)" }}>{a.owner === "comun" ? "común" : a.owner}</span>
            <span className="font-bold tabular-nums" style={{ color: a.balance < 0 ? "#FF3B30" : a.balance > 0 ? "#00C950" : "var(--text-primary)" }}>{euros(a.balance)}</span>
          </div>
        ))}
      </Section>
    </main>
  );
}
