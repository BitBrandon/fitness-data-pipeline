"use client";
// Phone navigation for Monster Fit: a simple bottom bar (4 main sections + "Más").
// "Más" opens a sheet with the other sections, sync, settings and the way back to Monster App.
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Ellipsis, RefreshCw, Settings, X } from "lucide-react";
import { SectionIcon } from "./icons";
import { useSettings } from "@/lib/settings";

const MAIN = ["/dashboard", "/workouts", "/meals", "/body"];

export default function BottomNav({ onSync }: { onSync: () => void }) {
  const pathname = usePathname();
  const { visibleSections, openSettings } = useSettings();
  const [more, setMore] = useState(false);

  useEffect(() => { setMore(false); }, [pathname]);

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");
  const main = visibleSections.filter(s => MAIN.includes(s.href));
  const rest = visibleSections.filter(s => !MAIN.includes(s.href));
  const moreActive = rest.some(s => isActive(s.href));

  return (
    <div className="md:hidden">
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex px-1 pt-1.5 pb-[max(env(safe-area-inset-bottom),0.5rem)]"
        style={{ background: "var(--bg-nav)", borderTop: "1px solid var(--border-col)" }}>
        {main.map(s => (
          <Link key={s.href} href={s.href} replace className="flex-1 flex flex-col items-center gap-0.5 py-1 text-[11px] font-semibold"
            style={{ color: isActive(s.href) ? "var(--c-hl)" : "var(--text-muted)" }}>
            <SectionIcon href={s.href} size={21} /> {s.label}
          </Link>
        ))}
        <button onClick={() => setMore(true)} className="flex-1 flex flex-col items-center gap-0.5 py-1 text-[11px] font-semibold"
          style={{ color: moreActive ? "var(--c-hl)" : "var(--text-muted)" }}>
          <Ellipsis size={21} /> Más
        </button>
      </nav>

      <AnimatePresence>
        {more && (
          <motion.div className="fixed inset-0 z-40 flex items-end" style={{ background: "rgba(0,0,0,0.6)" }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMore(false)}>
            <motion.div className="w-full rounded-t-3xl p-4 pb-[max(env(safe-area-inset-bottom),1.25rem)] space-y-3"
              style={{ background: "var(--surface)", border: "1px solid var(--border-col)" }}
              initial={{ y: 60 }} animate={{ y: 0 }} exit={{ y: 60 }} transition={{ type: "spring", damping: 28, stiffness: 320 }}
              onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <p className="text-sm font-black" style={{ color: "var(--text-primary)" }}>Más</p>
                <button onClick={() => setMore(false)} aria-label="Cerrar" style={{ color: "var(--text-muted)" }}><X size={20} /></button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {rest.map(s => (
                  <Link key={s.href} href={s.href} replace className="flex flex-col items-center gap-1.5 py-3 rounded-2xl text-xs font-semibold"
                    style={isActive(s.href)
                      ? { background: "var(--c-active-bg)", border: "1px solid var(--c-active-brd)", color: "var(--text-primary)" }
                      : { background: "var(--surface-2)", border: "1px solid transparent", color: "var(--text-primary)" }}>
                    <SectionIcon href={s.href} size={22} /> {s.label}
                  </Link>
                ))}
                <button onClick={() => { setMore(false); onSync(); }} className="flex flex-col items-center gap-1.5 py-3 rounded-2xl text-xs font-semibold"
                  style={{ background: "var(--surface-2)", color: "var(--text-primary)" }}>
                  <RefreshCw size={22} /> Sincronizar
                </button>
                <button onClick={() => { setMore(false); openSettings(); }} className="flex flex-col items-center gap-1.5 py-3 rounded-2xl text-xs font-semibold"
                  style={{ background: "var(--surface-2)", color: "var(--text-primary)" }}>
                  <Settings size={22} /> Ajustes
                </button>
              </div>
              <Link href="/" className="flex items-center justify-center gap-2 py-3 rounded-2xl text-sm font-bold"
                style={{ background: "var(--c-main)", color: "#fff" }}>
                <ArrowLeft size={16} /> Volver a Monster App
              </Link>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
