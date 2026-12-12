"use client";
// Monster App home: a bento of the modules, each with its mascot and a live number.
// Tapping one opens it with the card-expands-to-screen animation.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { ArrowDownRight, ArrowUpRight, BookOpen, Dumbbell, Gamepad2, Lightbulb, LogOut, Settings } from "lucide-react";
import MonsterLogo from "@/components/MonsterLogo";
import MonsterScene, { type Mood, type SceneKind } from "@/components/launcher/MonsterScenes";
import ThemePicker from "@/components/ThemePicker";
import { useModuleTransition } from "@/components/launcher/ModuleTransition";
import { useTheme } from "@/lib/theme";
import { clock, loadActive, type ActiveWorkout } from "@/lib/training";
import { nutritionApi } from "@/lib/nutrition";
import { euros, financeApi, localDate } from "@/lib/finance";
import { pantryApi } from "@/lib/pantry";
import { adminApi, type Status } from "@/lib/admin";
import { feedbackApi, type WeekSummary } from "@/lib/feedback";
import FeedbackSheet from "@/components/FeedbackSheet";

const EASE = [0.22, 1, 0.36, 1] as const;

function greeting(h: number) {
  return h < 6 ? "Buenas noches" : h < 13 ? "Buenos días" : h < 21 ? "Buenas tardes" : "Buenas noches";
}

/** A module of the home: glass card with a coloured glow, its mascot and one live number. */
function ModuleCard({ cardRef, onClick, color, delay, title, tagline, scene, mood = "normal", hero = false, stat, statLabel, children }: {
  cardRef: React.RefObject<HTMLButtonElement | null>; onClick: () => void; color: string; delay: number;
  title: string; tagline: string; scene: SceneKind; mood?: Mood; hero?: boolean; stat?: string; statLabel?: string; children?: React.ReactNode;
}) {
  return (
    <motion.button ref={cardRef} onClick={onClick}
      className={`relative text-left rounded-[1.9rem] ${hero ? "col-span-2 min-h-[15rem]" : "min-h-[13.5rem]"}`}
      initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.6, ease: EASE }} whileHover={{ y: -3 }} whileTap={{ scale: 0.98 }}>
      {hero && <span className="spin-border absolute inset-0 rounded-[1.9rem]" aria-hidden style={{ display: "block" }} />}
      <span className="absolute rounded-[1.8rem] overflow-hidden block"
        style={{ inset: hero ? 2 : 0, background: `radial-gradient(120% 90% at 0% 0%, ${color}66 0%, transparent 60%), radial-gradient(90% 70% at 100% 100%, ${color}33 0%, transparent 70%), #0d0814`,
          boxShadow: `inset 0 1px 0 rgba(255,255,255,0.1), 0 18px 50px -20px ${color}`, border: hero ? "none" : `1px solid ${color}44` }}>
        <span className={`absolute pointer-events-none ${hero ? "-right-16 -bottom-10" : "-right-9 -bottom-7"} ${mood !== "normal" ? "opacity-90" : hero ? "opacity-70" : "opacity-45"}`}><MonsterScene kind={scene} size={hero ? 250 : 150} mood={mood} /></span>
      </span>
      <span className="relative block p-5 h-full">
        <span className="flex items-start justify-between">
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] px-2.5 py-1 rounded-full text-white/90 whitespace-nowrap" style={{ background: "rgba(0,0,0,0.3)" }}>{tagline}</span>
          {hero && <span className="w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-white" style={{ background: "rgba(255,255,255,0.14)" }}><ArrowUpRight size={16} /></span>}
        </span>
        <span className="block mt-5 text-white" style={{ textShadow: "0 2px 12px rgba(0,0,0,0.55)" }}>
          <span className={`block font-black leading-none ${hero ? "text-5xl" : "text-[1.7rem]"}`}>{title}</span>
          {stat && (
            <span className="block mt-3">
              <span className={`block font-black tabular-nums leading-none ${hero ? "text-3xl" : "text-2xl"}`} style={{ color: "var(--c-hl)" }}>{stat}</span>
              <span className="block text-xs text-white/70 mt-1">{statLabel}</span>
            </span>
          )}
          {children}
        </span>
      </span>
    </motion.button>
  );
}

/** Last 7 days vs the 7 before: food, training, steps, spending, and what is about to expire. */
function WeekCard({ week, onOpenShop }: { week: WeekSummary; onOpenShop: () => void }) {
  const n = week.nutrition, t = week.training, a = week.activity, m = week.money;
  const delta = (now: number | null, prev: number | null, goodWhen: "up" | "down") => {
    if (now == null || prev == null || prev === 0) return null;
    const pct = Math.round(((now - prev) / prev) * 100);
    if (Math.abs(pct) < 3) return null;
    const good = goodWhen === "up" ? pct > 0 : pct < 0;
    return { pct, color: good ? "#00C950" : "#FF9F0A", up: pct > 0 };
  };
  const tiles = [
    { label: "Comida", value: n.avg_kcal != null ? `${n.avg_kcal.toLocaleString("es-ES")} kcal` : "—", sub: n.days_logged ? `${n.days_logged} día(s) apuntados${n.avg_protein_g ? ` · ${Math.round(n.avg_protein_g)} g prot.` : ""}` : "sin apuntar", d: null },
    { label: "Entrenos", value: String(t.sessions), sub: t.prev_sessions ? `${t.prev_sessions} la semana pasada` : "esta semana", d: delta(t.sessions, t.prev_sessions, "up") },
    { label: "Pasos al día", value: a.avg_steps != null ? a.avg_steps.toLocaleString("es-ES") : "—", sub: "de media", d: delta(a.avg_steps, a.prev_avg_steps, "up") },
    { label: "Gasto", value: m.spent != null ? `${Math.round(m.spent).toLocaleString("es-ES")} €` : "—", sub: m.prev_spent ? `antes ${Math.round(m.prev_spent)} €` : "7 días", d: delta(m.spent, m.prev_spent, "down") },
  ];
  return (
    <motion.section className="mt-7 rounded-2xl p-4" style={{ background: "var(--surface)", border: "1px solid var(--border-col)" }}
      initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, duration: 0.6, ease: EASE }}>
      <p className="text-xs font-bold uppercase tracking-[0.14em] mb-3" style={{ color: "var(--text-muted)" }}>Tu semana · últimos 7 días</p>
      <div className="grid grid-cols-2 gap-2.5">
        {tiles.map(x => (
          <div key={x.label} className="rounded-xl p-3" style={{ background: "var(--surface-2)" }}>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>{x.label}</p>
            <p className="text-xl font-black tabular-nums flex items-center gap-1.5" style={{ color: "var(--text-primary)" }}>
              {x.value}
              {x.d && <span className="text-xs font-bold flex items-center" style={{ color: x.d.color }}>{x.d.up ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{Math.abs(x.d.pct)}%</span>}
            </p>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>{x.sub}</p>
          </div>
        ))}
      </div>
      {week.expiring.length > 0 && (
        <button onClick={onOpenShop} className="w-full mt-3 text-left rounded-xl p-3" style={{ background: "#FF9F0A1A", border: "1px solid #FF9F0A55" }}>
          <p className="text-xs font-bold" style={{ color: "#FF9F0A" }}>Gástalo pronto</p>
          <p className="text-sm" style={{ color: "var(--text-primary)" }}>
            {week.expiring.slice(0, 4).map(e => `${e.name} (${e.days_left < 0 ? "caducado" : e.days_left === 0 ? "hoy" : e.days_left === 1 ? "mañana" : `${e.days_left} d`})`).join(" · ")}
          </p>
        </button>
      )}
    </motion.section>
  );
}

export default function MonsterAppHome() {
  const router = useRouter();
  const { accents } = useTheme();
  const { enter } = useModuleTransition();
  const fitRef = useRef<HTMLButtonElement>(null);
  const finRef = useRef<HTMLButtonElement>(null);
  const shopRef = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);
  const [username, setUsername] = useState("");
  const [active, setActive] = useState<ActiveWorkout | null>(null);
  const [now, setNow] = useState(() => new Date());
  // live numbers (each one is optional: if a module is empty or offline its card just shows the name)
  const [kcal, setKcal] = useState<{ kcal: number; protein: number } | null>(null);
  const [spent, setSpent] = useState<number | null>(null);
  const [toBuy, setToBuy] = useState<number | null>(null);
  const [system, setSystem] = useState<Status | null>(null);
  const [week, setWeek] = useState<WeekSummary | null>(null);
  const [notes, setNotes] = useState(false);

  useEffect(() => {
    if (!localStorage.getItem("token")) { router.replace("/login"); return; }
    setUsername(localStorage.getItem("username") ?? "");
    setActive(loadActive());
    setReady(true);
    router.prefetch("/dashboard");
    nutritionApi.day(localDate()).then(d => setKcal({ kcal: d.totals.kcal ?? 0, protein: d.totals.protein_g ?? 0 })).catch(() => {});
    financeApi.dashboard().then(d => setSpent(d.accounts.length ? d.month.spent : null)).catch(() => {});
    pantryApi.items().then(d => setToBuy(d.items.filter(i => i.on_list && !i.checked).length)).catch(() => {});
    feedbackApi.week().then(setWeek).catch(() => {});
    adminApi.me().then(m => { if (m.role === "admin") adminApi.status().then(setSystem).catch(() => {}); }).catch(() => {});
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, [router]);

  if (!ready) return <div className="min-h-screen" />;

  function open(ref: React.RefObject<HTMLButtonElement | null>, href: string, title: string, accent: string, scene: SceneKind) {
    const r = ref.current?.getBoundingClientRect();
    if (!r) { router.push(href); return; }
    enter({ href, title, accent, scene, from: { top: r.top, left: r.left, width: r.width, height: r.height } });
  }
  const openFit = () => open(fitRef, "/dashboard", "Guarida Fit", accents.main, "fit");
  const openFinanzas = () => open(finRef, "/finanzas", "Guarida Finanzas", accents.light, "finanzas");
  const openCompra = () => open(shopRef, "/compra", "Guarida Compra", accents.hl2, "compra");

  function logout() {
    localStorage.removeItem("token");
    localStorage.removeItem("username");
    router.replace("/login");
  }

  const name = username ? username.charAt(0).toUpperCase() + username.slice(1) : "";
  const date = now.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="min-h-screen relative">
      <div className="relative max-w-3xl mx-auto px-5 pt-6 pb-16">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <MonsterLogo size={36} />
            <span className="text-xl font-black" style={{ color: "var(--text-primary)" }}>
              Guarida
            </span>
          </div>
          <div className="flex items-center gap-3 rounded-full px-3 py-1.5 glass" style={{ color: "var(--text-muted)" }}>
            <ThemePicker compact />
            <button onClick={logout} title="Salir" aria-label="Salir"><LogOut size={17} /></button>
          </div>
        </header>

        <motion.div className="mt-10 mb-7" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }}>
          <p className="text-sm first-letter:uppercase" style={{ color: "var(--text-muted)" }}>{date}</p>
          <h1 className="text-[2.6rem] md:text-5xl font-black leading-[1.02] mt-1" style={{ color: "var(--text-primary)" }}>
            {greeting(now.getHours())}{name && <>,<br /><span style={{ color: "var(--c-hl)" }}>{name}</span></>}
          </h1>
        </motion.div>

        <div className="grid grid-cols-2 gap-3.5">
          <ModuleCard cardRef={fitRef} onClick={openFit} color={accents.main} delay={0.1} hero scene="fit" mood={week?.moods.fit}
            title="Guarida Fit" tagline="Salud y entrenos"
            stat={kcal ? `${Math.round(kcal.kcal).toLocaleString("es-ES")} kcal` : undefined}
            statLabel={kcal ? `comidas de hoy · ${Math.round(kcal.protein)} g de proteína` : undefined}>
            {active && (
              <span className="inline-flex items-center gap-1.5 mt-3 text-xs font-bold px-3 py-1.5 rounded-full" style={{ background: "var(--c-hl)", color: "#111" }}>
                <Dumbbell size={13} />{active.editing ? "Editando un entreno" : `Entreno en curso · ${clock((now.getTime() - new Date(active.started_at).getTime()) / 1000)}`}
              </span>
            )}
          </ModuleCard>
          <ModuleCard cardRef={finRef} onClick={openFinanzas} color={accents.light} delay={0.18} scene="finanzas" mood={week?.moods.finanzas}
            title="Finanzas" tagline="En pareja"
            stat={spent != null ? euros(spent, false) : undefined} statLabel={spent != null ? "gastado este mes" : undefined} />
          <ModuleCard cardRef={shopRef} onClick={openCompra} color={accents.hl2} delay={0.26} scene="compra" mood={week?.moods.compra}
            title="Compra" tagline="Y despensa"
            stat={toBuy != null ? String(toBuy) : undefined} statLabel={toBuy != null ? (toBuy === 1 ? "cosa por comprar" : "cosas por comprar") : undefined} />
        </div>

        {week && <WeekCard week={week} onOpenShop={() => router.push("/compra")} />}

        <motion.button onClick={() => router.push("/sistema")} className="w-full mt-7 rounded-2xl p-4 flex items-center gap-3 text-left glass"
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.34, duration: 0.6, ease: EASE }} whileTap={{ scale: 0.98 }}>
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: system ? (system.all_ok ? "#00C950" : "#FF9F0A") : "var(--text-muted)", boxShadow: system?.all_ok ? "0 0 10px #00C950" : undefined }} />
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-bold" style={{ color: "var(--text-primary)" }}>
              {system ? (system.all_ok ? "Todo en orden en la Guarida" : `${system.problems} aviso(s) en la Guarida`) : "Sistema y ajustes"}
            </span>
            <span className="block text-xs truncate" style={{ color: "var(--text-muted)" }}>
              {system ? system.checks.filter(c => c.ok === false).map(c => c.label).join(" · ") || "Servidor, IA, copias, disco y Tailscale" : "Tu cuenta, contraseña y ajustes"}
            </span>
          </span>
          <ArrowUpRight size={16} style={{ color: "var(--text-muted)" }} />
        </motion.button>

        <motion.button onClick={() => router.push("/ideas")} className="w-full mt-3 rounded-2xl p-4 flex items-center gap-3 text-left glass"
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.38, duration: 0.6, ease: EASE }} whileTap={{ scale: 0.98 }}>
          <BookOpen size={20} style={{ color: "var(--c-hl)" }} className="shrink-0" />
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-bold" style={{ color: "var(--text-primary)" }}>Cuaderno de ideas</span>
            <span className="block text-xs truncate" style={{ color: "var(--text-muted)" }}>El juego, notas y documentos</span>
          </span>
          <ArrowUpRight size={16} style={{ color: "var(--text-muted)" }} />
        </motion.button>

        <motion.div className="mt-7" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4, duration: 0.6, ease: EASE }}>
          <p className="text-xs font-bold uppercase tracking-[0.14em] mb-3" style={{ color: "var(--text-muted)" }}>Atajos</p>
          <div className="flex gap-2.5 overflow-x-auto -mx-5 px-5 pb-1">
            {[
              { label: "Anotar una mejora", icon: <Lightbulb size={16} />, href: "#buzon" },
              { label: "Ideas del juego", icon: <Gamepad2 size={16} />, href: "/ideas/juego" },
              { label: "Cuaderno de ideas", icon: <BookOpen size={16} />, href: "/ideas" },
              { label: "Sistema y ajustes", icon: <Settings size={16} />, href: "/sistema" },
            ].map(a => (
              <button key={a.label} onClick={() => (a.href === "#buzon" ? setNotes(true) : router.push(a.href))} className="glass shrink-0 flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold"
                style={{ color: "var(--text-primary)" }}>
                <span style={{ color: "var(--c-hl)" }}>{a.icon}</span>{a.label}
              </button>
            ))}
          </div>
        </motion.div>
      </div>
      {notes && <FeedbackSheet onClose={() => setNotes(false)} />}
    </div>
  );
}
