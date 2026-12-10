"use client";
// Layout of the Monster Finanzas module: sidebar on desktop, tab bar at the bottom on the phone.
import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import { ArrowLeftRight, Landmark, LayoutDashboard, LogOut, PiggyBank, Repeat, type LucideIcon } from "lucide-react";
import BackToApp from "@/components/launcher/BackToApp";
import MonsterLogo from "@/components/MonsterLogo";
import ThemePicker from "@/components/ThemePicker";

const SECTIONS: { href: string; label: string; Icon: LucideIcon }[] = [
  { href: "/finanzas", label: "Resumen", Icon: LayoutDashboard },
  { href: "/finanzas/movimientos", label: "Movimientos", Icon: ArrowLeftRight },
  { href: "/finanzas/suscripciones", label: "Suscripciones", Icon: Repeat },
  { href: "/finanzas/ahorro", label: "Ahorro", Icon: PiggyBank },
  { href: "/finanzas/cuentas", label: "Cuentas", Icon: Landmark },
];

function Brand({ size = 30 }: { size?: number }) {
  return (
    <Link href="/" title="Volver a Monster App" className="flex items-center gap-2.5 group">
      <MonsterLogo size={size} />
      <div className="leading-none">
        <span className="block text-sm font-black uppercase tracking-widest"
          style={{ color: "var(--text-primary)", textShadow: "0 0 6px var(--c-main), 0 0 14px var(--c-main)" }}>Monster</span>
        <span className="block text-[11px] font-black uppercase tracking-[0.25em]"
          style={{ color: "var(--c-hl)", textShadow: "0 0 6px var(--c-hl)" }}>Finanzas</span>
      </div>
    </Link>
  );
}

export default function FinanceShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const active = (href: string) => (href === "/finanzas" ? pathname === href : pathname.startsWith(href));

  useEffect(() => { if (!localStorage.getItem("token")) router.replace("/login"); }, [router]);

  function logout() {
    localStorage.removeItem("token");
    localStorage.removeItem("username");
    router.replace("/login");
  }

  return (
    <div className="min-h-screen" style={{ background: "var(--bg)" }}>
      {/* desktop sidebar */}
      <aside className="hidden md:flex flex-col w-56 min-h-screen fixed left-0 top-0 z-20"
        style={{ background: "var(--bg-nav)", borderRight: "1px solid var(--border-col)" }}>
        <div className="flex items-center justify-between px-4 py-5" style={{ borderBottom: "1px solid var(--border-col)" }}>
          <Brand />
        </div>
        <BackToApp />
        <nav className="flex-1 px-3 py-4 space-y-1">
          {SECTIONS.map(({ href, label, Icon }) => (
            <Link key={href} href={href} replace className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all"
              style={active(href)
                ? { background: "var(--c-active-bg)", border: "1px solid var(--c-active-brd)", color: "var(--text-primary)" }
                : { border: "1px solid transparent", color: "var(--text-muted)" }}>
              <Icon size={18} /> <span className="font-medium">{label}</span>
              {active(href) && <span className="ml-auto w-1.5 h-1.5 rounded-full" style={{ background: "var(--c-hl)" }} />}
            </Link>
          ))}
        </nav>
        <div className="px-3 py-4 flex items-center justify-between" style={{ borderTop: "1px solid var(--border-col)" }}>
          <ThemePicker compact up align="left" />
          <button onClick={logout} className="text-xs px-2 py-1 rounded-lg inline-flex items-center gap-1"
            style={{ color: "var(--text-muted)", border: "1px solid var(--border-col)" }}>
            <LogOut size={12} /> Salir
          </button>
        </div>
      </aside>

      {/* phone: top bar + bottom tabs */}
      <header className="md:hidden fixed top-0 left-0 right-0 z-20 h-12 flex items-center justify-between px-4"
        style={{ background: "var(--bg-nav)", borderBottom: "1px solid var(--border-col)" }}>
        <div className="flex items-center gap-2"><BackToApp variant="icon" /><Brand size={24} /></div>
        <div className="flex items-center gap-4" style={{ color: "var(--text-muted)" }}>
          <ThemePicker compact />
          <button onClick={logout} title="Salir" style={{ color: "#FF3B30" }}><LogOut size={17} /></button>
        </div>
      </header>
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 px-1 pt-1.5 pb-[max(env(safe-area-inset-bottom),0.5rem)]"
        style={{ background: "var(--bg-nav)", borderTop: "1px solid var(--border-col)" }}>
        {SECTIONS.map(({ href, label, Icon }) => (
          <Link key={href} href={href} replace className="flex flex-col items-center gap-0.5 py-1 text-[10px] font-semibold"
            style={{ color: active(href) ? "var(--c-hl)" : "var(--text-muted)" }}>
            <Icon size={20} /> {label}
          </Link>
        ))}
      </nav>

      <motion.div className="md:pl-56 pt-12 md:pt-0 pb-24 md:pb-0"
        initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}>
        {children}
      </motion.div>
    </div>
  );
}
