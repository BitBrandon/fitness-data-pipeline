"use client";
// Monster App home: pick a module. Monster Fit opens with the card-expands-to-screen animation.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { ArrowRight, Dumbbell, LogOut, ShoppingCart, Wallet } from "lucide-react";
import MonsterLogo from "@/components/MonsterLogo";
import MonsterScene, { type SceneKind } from "@/components/launcher/MonsterScenes";
import ThemePicker from "@/components/ThemePicker";
import { useModuleTransition } from "@/components/launcher/ModuleTransition";
import { useTheme } from "@/lib/theme";
import { clock, loadActive, type ActiveWorkout } from "@/lib/training";

const EASE = [0.22, 1, 0.36, 1] as const;

function greeting(h: number) {
  return h < 6 ? "Buenas noches" : h < 13 ? "Buenos días" : h < 21 ? "Buenas tardes" : "Buenas noches";
}

/** Slow-moving glows in the brand colours + a faint grid. */
function Backdrop() {
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
      <motion.div className="absolute w-[60vmax] h-[60vmax] rounded-full blur-3xl opacity-30"
        style={{ background: "radial-gradient(circle, var(--c-main), transparent 65%)", top: "-20vmax", left: "-15vmax" }}
        animate={{ x: [0, 60, 0], y: [0, 40, 0] }} transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }} />
      <motion.div className="absolute w-[50vmax] h-[50vmax] rounded-full blur-3xl opacity-25"
        style={{ background: "radial-gradient(circle, #D7092F, transparent 65%)", bottom: "-20vmax", right: "-15vmax" }}
        animate={{ x: [0, -50, 0], y: [0, -30, 0] }} transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }} />
      <div className="absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage: "linear-gradient(var(--text-muted) 1px, transparent 1px), linear-gradient(90deg, var(--text-muted) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
          maskImage: "radial-gradient(ellipse at center, black 30%, transparent 75%)",
        }} />
    </div>
  );
}

/** Big module card: same size and layout for every module, each in its own colour. */
function ModuleCard({ cardRef, onClick, color, glow, delay, title, tagline, chips, icon, scene, badge, shade = false }: {
  cardRef: React.RefObject<HTMLButtonElement | null>; onClick: () => void; color: string; glow: string; delay: number;
  title: string; tagline: string; chips: string[]; icon: (size: number) => React.ReactNode; scene: SceneKind;
  badge?: React.ReactNode; shade?: boolean;  // shade: darken bright colours so white text stays readable
}) {
  const gradient = `linear-gradient(140deg, ${color} 0%, ${color}CC 40%, #14060C 100%)`;
  return (
    <motion.button ref={cardRef} onClick={onClick}
      className="w-full text-left rounded-3xl p-6 md:p-8 relative overflow-hidden"
      style={{
        background: shade ? `linear-gradient(rgba(0,0,0,0.42), rgba(0,0,0,0.42)), ${gradient}` : gradient,
        border: `1px solid ${color}66`,
        boxShadow: `0 0 40px ${glow}, inset 0 1px 0 rgba(255,255,255,0.08)`,
      }}
      initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.6, ease: EASE }}
      whileHover={{ scale: 1.015 }} whileTap={{ scale: 0.985 }}>
      <div className="absolute -right-3 -bottom-3 opacity-[0.28] pointer-events-none">
        <MonsterScene kind={scene} size={230} />
      </div>
      <div className="relative">
        <div className="w-14 h-14 rounded-2xl flex items-center justify-center" style={{ background: "rgba(0,0,0,0.25)" }}>{icon(30)}</div>
        <h2 className="mt-4 text-3xl font-black uppercase tracking-[0.15em] text-white"
          style={{ textShadow: "0 0 10px rgba(255,255,255,0.35), 0 2px 8px rgba(0,0,0,0.4)" }}>
          Monster <span style={{ color: "var(--c-hl)" }}>{title}</span>
        </h2>
        <p className="text-sm text-white/85 mt-1">{tagline}</p>
        <div className="flex flex-wrap gap-1.5 mt-4">
          {chips.map(t => (
            <span key={t} className="text-[11px] px-2.5 py-1 rounded-full text-white/90"
              style={{ background: "rgba(0,0,0,0.25)", border: "1px solid rgba(255,255,255,0.12)" }}>{t}</span>
          ))}
        </div>
        {badge && (
          <p className="mt-4 inline-flex items-center gap-2 text-xs font-bold px-3 py-1.5 rounded-full" style={{ background: "var(--c-hl)", color: "#111" }}>
            {badge}
          </p>
        )}
        <span className="mt-6 flex items-center gap-1.5 text-sm font-bold text-white">Entrar <ArrowRight size={16} /></span>
      </div>
    </motion.button>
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

  useEffect(() => {
    if (!localStorage.getItem("token")) { router.replace("/login"); return; }
    setUsername(localStorage.getItem("username") ?? "");
    setActive(loadActive());
    setReady(true);
    router.prefetch("/dashboard");
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, [router]);

  if (!ready) return <div className="min-h-screen" style={{ background: "var(--bg)" }} />;

  function open(ref: React.RefObject<HTMLButtonElement | null>, href: string, title: string, accent: string, scene: SceneKind) {
    const r = ref.current?.getBoundingClientRect();
    if (!r) { router.push(href); return; }
    enter({ href, title, accent, scene, from: { top: r.top, left: r.left, width: r.width, height: r.height } });
  }
  const openFit = () => open(fitRef, "/dashboard", "Monster Fit", accents.main, "fit");
  const openFinanzas = () => open(finRef, "/finanzas", "Monster Finanzas", accents.light, "finanzas");
  const openCompra = () => open(shopRef, "/compra", "Lista de la compra", accents.hl2, "compra");

  function logout() {
    localStorage.removeItem("token");
    localStorage.removeItem("username");
    router.replace("/login");
  }

  const name = username ? username.charAt(0).toUpperCase() + username.slice(1) : "";
  const date = now.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="min-h-screen relative" style={{ background: "var(--bg)" }}>
      <Backdrop />

      <div className="relative max-w-3xl mx-auto px-5 pt-6 pb-16">
        {/* top bar */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <MonsterLogo size={34} />
            <span className="text-lg font-black uppercase tracking-[0.2em]"
              style={{ color: "var(--text-primary)", textShadow: "0 0 8px var(--c-main), 0 0 22px var(--c-glow)" }}>
              Monster <span style={{ color: "var(--c-hl)", textShadow: "0 0 8px var(--c-hl)" }}>App</span>
            </span>
          </div>
          <div className="flex items-center gap-4" style={{ color: "var(--text-muted)" }}>
            <ThemePicker />
            <button onClick={logout} title="Salir"><LogOut size={18} /></button>
          </div>
        </header>

        {/* greeting */}
        <motion.div className="mt-12 mb-8" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: EASE }}>
          <p className="text-sm capitalize" style={{ color: "var(--text-muted)" }}>{date}</p>
          <h1 className="text-3xl md:text-4xl font-black mt-1" style={{ color: "var(--text-primary)" }}>
            {greeting(now.getHours())}{name && <>, <span style={{ color: "var(--c-hl)" }}>{name}</span></>}
          </h1>
          <p className="text-sm mt-2" style={{ color: "var(--text-muted)" }}>¿Qué abrimos hoy?</p>
        </motion.div>

        <div className="space-y-4">
          <ModuleCard cardRef={fitRef} onClick={openFit} color={accents.main} glow={accents.glow} delay={0.1}
            title="Fit" tagline="Salud, entrenos y comidas" chips={["Entrenos", "Comidas", "Sueño", "Pulso", "Cuerpo"]}
            icon={size => <MonsterLogo size={size} />} scene="fit"
            badge={active ? <><Dumbbell size={13} />{active.editing ? "Editando un entreno" : `Entreno en curso · ${clock((now.getTime() - new Date(active.started_at).getTime()) / 1000)}`}</> : null} />
          <ModuleCard cardRef={finRef} onClick={openFinanzas} color={accents.light} glow={accents.glow} delay={0.18}
            title="Finanzas" tagline="Gastos, ahorro y suscripciones, en pareja" chips={["Resumen", "Movimientos", "Suscripciones", "Ahorro"]}
            icon={size => <Wallet size={size} strokeWidth={size > 100 ? 1.2 : 2} className="text-white" />} scene="finanzas" />
          <ModuleCard cardRef={shopRef} onClick={openCompra} color={accents.hl2} glow={accents.glow} delay={0.26} shade
            title="Compra" tagline="Lo que falta y lo que hay en casa" chips={["Lista", "Despensa", "Se descuenta al comer"]}
            icon={size => <ShoppingCart size={size} strokeWidth={size > 100 ? 1.2 : 2} className="text-white" />} scene="compra" />
        </div>
      </div>
    </div>
  );
}
