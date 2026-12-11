"use client";
// Floating bottom bar for the phone (glass, rounded): the active section grows into a coloured
// pill with its name, the rest show just their icon. Shared by Monster Fit and Monster Finanzas.
import Link from "next/link";
import { motion } from "motion/react";

export type DockItem = {
  key: string; label: string; icon: React.ReactNode; active: boolean;
  href?: string; onClick?: () => void;
};

export default function Dock({ items }: { items: DockItem[] }) {
  return (
    <nav className="md:hidden fixed z-30 left-3 right-3 bottom-[max(env(safe-area-inset-bottom),0.75rem)] glass rounded-[1.75rem] p-1.5 flex gap-1"
      aria-label="Navegación">
      {items.map(it => {
        const inner = (
          <span className="relative z-10 h-12 flex items-center justify-center gap-1.5 px-2"
            style={{ color: it.active ? "#fff" : "var(--text-muted)" }}>
            {it.icon}
            {it.active && (
              <motion.span className="text-[13px] font-bold whitespace-nowrap" initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: "auto" }}
                transition={{ duration: 0.25 }}>{it.label}</motion.span>
            )}
          </span>
        );
        return (
          <motion.div key={it.key} layout transition={{ type: "spring", stiffness: 420, damping: 34 }}
            className="relative" style={{ flexGrow: it.active ? 2.6 : 1, flexBasis: 0, minWidth: 0 }}>
            {it.active && (
              <motion.span layoutId="dock-pill" className="absolute inset-0 rounded-[1.3rem]"
                style={{ background: "linear-gradient(135deg, var(--c-main), var(--c-light))", boxShadow: "0 6px 18px -4px var(--c-glow), inset 0 1px 0 rgba(255,255,255,0.25)" }}
                transition={{ type: "spring", stiffness: 420, damping: 34 }} />
            )}
            {it.href
              ? <Link href={it.href} replace aria-label={it.label} aria-current={it.active ? "page" : undefined} className="block">{inner}</Link>
              : <button type="button" onClick={it.onClick} aria-label={it.label} className="block w-full">{inner}</button>}
          </motion.div>
        );
      })}
    </nav>
  );
}
