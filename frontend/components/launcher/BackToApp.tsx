"use client";
// "Back to Monster App" inside every module: a row at the top of the sidebar (the arrow
// slides on hover) and an arrow button on the phone's top bar.
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowLeft, LayoutGrid } from "lucide-react";

export default function BackToApp({ variant = "row" }: { variant?: "row" | "icon" }) {
  if (variant === "icon") {
    return (
      <Link href="/" aria-label="Volver a Monster App" title="Volver a Monster App"
        className="w-8 h-8 -ml-1 rounded-xl flex items-center justify-center active:scale-90 transition-transform"
        style={{ background: "var(--surface-2)", color: "var(--text-primary)" }}>
        <ArrowLeft size={17} />
      </Link>
    );
  }
  return (
    <motion.div initial="rest" whileHover="hover" animate="rest">
      <Link href="/" title="Volver a Monster App"
        className="flex items-center gap-2 mx-3 mt-3 px-3 py-2 rounded-xl text-xs font-semibold transition-colors"
        style={{ color: "var(--text-muted)", background: "var(--surface-2)", border: "1px solid var(--border-col)" }}>
        <motion.span variants={{ rest: { x: 0 }, hover: { x: -4 } }} transition={{ type: "spring", stiffness: 400, damping: 20 }}>
          <ArrowLeft size={14} />
        </motion.span>
        <motion.span variants={{ rest: { color: "var(--text-muted)" }, hover: { color: "var(--text-primary)" } }}>
          Volver a Monster App
        </motion.span>
        <LayoutGrid size={13} className="ml-auto opacity-60" />
      </Link>
    </motion.div>
  );
}
