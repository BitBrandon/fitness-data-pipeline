"use client";
// Monster Finanzas home: balance, this month vs last, fixed costs, savings, categories, goals.
import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowDownRight, ArrowUpRight, CalendarClock, FileUp, Landmark, Plus } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import LoadingScreen from "@/components/LoadingScreen";
import { AnimatedEuros, CategoryIcon, LiquidBar, ReplayOnHover } from "@/components/finance/ui";
import { useTheme } from "@/lib/theme";
import { Dashboard, PERIOD_LABEL, euros, financeApi, monthName } from "@/lib/finance";

const EASE = [0.22, 1, 0.36, 1] as const;
const card = { background: "var(--surface)", border: "1px solid var(--border-col)" };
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

export default function FinanzasHome() {
  const { accents } = useTheme();
  const [d, setD] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");

  useEffect(() => { financeApi.dashboard().then(setD).catch(e => setError((e as Error).message)); }, []);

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
  const monthLabel = new Date(`${d.today}T12:00:00`).toLocaleDateString("es-ES", { month: "long", year: "numeric" });
  const maxCat = Math.max(1, ...d.by_category.map(c => Math.max(c.spent, c.budget ?? 0)));

  const kpis = [
    { label: "Saldo total", value: d.balance, color: "var(--text-primary)", sub: `${d.accounts.length} cuenta${d.accounts.length > 1 ? "s" : ""}` },
    { label: "Gastado este mes", value: month.spent, color: accents.hl2,
      sub: vsPrev == null ? "Sin datos del mes pasado" : `${vsPrev > 0 ? "+" : ""}${vsPrev}% que el mes pasado a estas alturas`,
      trend: vsPrev },
    { label: "Gasto fijo al mes", value: d.fixed_monthly, color: accents.light, sub: "Suscripciones y cuotas" },
    { label: "Ahorrado este mes", value: month.saved, color: month.saved >= 0 ? "#00C950" : "#FF3B30", sub: `Ingresos ${euros(month.income, false)}` },
  ];

  return (
    <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-[9px] tracking-[0.3em] font-semibold uppercase capitalize" style={{ color: accents.hl }}>{monthLabel}</p>
          <h1 className="text-xl font-black" style={{ color: "var(--text-primary)" }}>Resumen</h1>
        </div>
        <div className="flex gap-2">
          <Link href="/finanzas/importar" className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl"
            style={{ ...card, color: "var(--text-primary)" }}><FileUp size={14} /> Importar</Link>
          <Link href="/finanzas/movimientos?nuevo=1" className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl"
            style={{ background: accents.main, color: "#fff" }}><Plus size={14} /> Gasto</Link>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3">
        {kpis.map((k, i) => (
          <motion.div key={k.label} className="rounded-2xl p-4 lift" style={card}
            initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06, duration: 0.5, ease: EASE }}>
            <p className="text-[9px] uppercase tracking-widest mb-1" style={{ color: "var(--text-muted)" }}>{k.label}</p>
            <AnimatedEuros value={k.value} className="text-xl md:text-2xl font-black tabular-nums block" style={{ color: k.color }} />
            <p className="text-[10px] mt-1 flex items-center gap-1" style={{ color: "var(--text-muted)" }}>
              {k.trend != null && (k.trend > 0
                ? <ArrowUpRight size={12} style={{ color: "#FF3B30" }} />
                : <ArrowDownRight size={12} style={{ color: "#00C950" }} />)}
              {k.sub}
            </p>
          </motion.div>
        ))}
      </div>

      {/* cumulative spending */}
      <Section title="Gasto acumulado · este mes frente al anterior" delay={0.25}>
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

      {/* categories */}
      <Section title="En qué se va este mes" delay={0.3}
        action={<Link href="/finanzas/cuentas#categorias" className="text-[10px]" style={{ color: "var(--text-muted)" }}>Presupuestos</Link>}>
        {d.by_category.length === 0 && <p className="text-sm" style={{ color: "var(--text-muted)" }}>Aún no hay gastos este mes.</p>}
        {d.by_category.map(c => (
          <div key={c.category_id} className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm">
              <span style={{ color: accents.hl }}><CategoryIcon icon={c.icon} size={15} /></span>
              <span className="flex-1 truncate" style={{ color: "var(--text-primary)" }}>{c.name}</span>
              <span className="font-bold tabular-nums" style={{ color: "var(--text-primary)" }}>{euros(c.spent, false)}</span>
              {c.budget != null && <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>/ {euros(c.budget, false)}</span>}
            </div>
            <LiquidBar value={c.spent} max={c.budget ?? maxCat} color={accents.main} over={c.budget != null ? "#FF3B30" : accents.main} />
          </div>
        ))}
      </Section>

      <div className="grid md:grid-cols-2 gap-4">
        {/* goals */}
        <Section title="Objetivos de ahorro" delay={0.35}
          action={<Link href="/finanzas/ahorro" className="text-[10px]" style={{ color: "var(--text-muted)" }}>Ver todos</Link>}>
          {d.goals.length === 0 && <p className="text-sm" style={{ color: "var(--text-muted)" }}>Crea uno en Ahorro (p. ej. «PC nuevo»).</p>}
          {d.goals.slice(0, 4).map(g => (
            <div key={g.goal_id} className="space-y-1.5">
              <div className="flex justify-between text-sm">
                <span style={{ color: "var(--text-primary)" }}>{g.name}</span>
                <span className="tabular-nums" style={{ color: "var(--text-muted)" }}>{euros(g.saved, false)} / {euros(g.target, false)}</span>
              </div>
              <LiquidBar value={g.saved} max={g.target} color={accents.hl} over={accents.hl} />
            </div>
          ))}
        </Section>

        {/* upcoming charges */}
        <Section title="Próximos cobros · 30 días" delay={0.4}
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
        </Section>
      </div>

      {/* 6 months */}
      <Section title="Últimos 6 meses · ingresos y gastos" delay={0.45}>
        <ReplayOnHover className="h-44">
          {key => (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart key={key} data={d.months.map(m => ({ ...m, label: monthName(m.month) }))} margin={{ top: 5, right: 0, left: -10, bottom: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--chart-tick)" }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 9, fill: "var(--chart-tick)" }} tickLine={false} axisLine={false} tickFormatter={v => `${Math.round(v / 100) / 10}k`} />
                <Tooltip contentStyle={tooltip} formatter={(v, n) => [euros(Number(v), false), n === "income" ? "Ingresos" : "Gastos"]} />
                <Bar dataKey="income" fill="#00C950" radius={[4, 4, 0, 0]} animationDuration={900} />
                <Bar dataKey="spent" fill={accents.main} radius={[4, 4, 0, 0]} animationDuration={900} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ReplayOnHover>
      </Section>

      {/* accounts */}
      <Section title="Cuentas" delay={0.5}
        action={<Link href="/finanzas/cuentas" className="text-[10px]" style={{ color: "var(--text-muted)" }}>Gestionar</Link>}>
        {d.accounts.map(a => (
          <div key={a.account_id} className="flex items-center gap-2 text-sm">
            <Landmark size={14} style={{ color: "var(--text-muted)" }} />
            <span className="flex-1 truncate" style={{ color: "var(--text-primary)" }}>{a.name}</span>
            <span className="text-[11px] capitalize" style={{ color: "var(--text-muted)" }}>{a.owner === "comun" ? "común" : a.owner}</span>
            <span className="font-bold tabular-nums" style={{ color: a.balance < 0 ? "#FF3B30" : "var(--text-primary)" }}>{euros(a.balance)}</span>
          </div>
        ))}
      </Section>
    </main>
  );
}
