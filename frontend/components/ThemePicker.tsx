"use client";
// Theme dropdown: pick a theme directly (instead of cycling to "the next one").
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown } from "lucide-react";
import { ThemeIcon } from "./icons";
import { ACCENTS, CYCLE, THEME_META, useTheme, type Theme } from "@/lib/theme";

const BG: Record<Theme, string> = { dark: "#0A0A0A", rojo: "#070506", light: "#F3F4F6", sakura: "#0B0609" };

export default function ThemePicker({ compact = false, align = "right", up = false }: {
  compact?: boolean;          // icon only (mobile bar)
  align?: "left" | "right";
  up?: boolean;               // open upwards (sidebar footer)
}) {
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(o => !o)} title="Elegir tema" aria-haspopup="listbox" aria-expanded={open}
        className="flex items-center gap-1.5 rounded-lg px-1.5 py-1 hover:opacity-80 transition-opacity"
        style={{ color: "var(--text-muted)" }}>
        <ThemeIcon theme={theme} size={compact ? 18 : 16} />
        {!compact && <><span className="text-xs">{THEME_META[theme].label}</span><ChevronDown size={12} /></>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul role="listbox"
            className={`absolute z-[60] w-44 rounded-2xl p-1.5 shadow-2xl ${align === "right" ? "right-0" : "left-0"} ${up ? "bottom-full mb-2" : "top-full mt-2"}`}
            style={{ background: "var(--surface)", border: "1px solid var(--border-col)" }}
            initial={{ opacity: 0, y: up ? 6 : -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: up ? 6 : -6, scale: 0.97 }} transition={{ duration: 0.15 }}>
            {CYCLE.map(t => (
              <li key={t}>
                <button role="option" aria-selected={t === theme} onClick={() => { setTheme(t); setOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-sm row-hover"
                  style={{ color: "var(--text-primary)" }}>
                  {/* swatch: background + main + highlight */}
                  <span className="w-7 h-7 rounded-lg flex items-center justify-center gap-0.5 shrink-0"
                    style={{ background: BG[t], border: "1px solid var(--border-col)" }}>
                    <span className="w-2 h-2 rounded-full" style={{ background: ACCENTS[t].main }} />
                    <span className="w-2 h-2 rounded-full" style={{ background: ACCENTS[t].hl }} />
                  </span>
                  <span className="flex-1 text-left">{THEME_META[t].label}</span>
                  {t === theme && <Check size={14} style={{ color: "var(--c-hl)" }} />}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
