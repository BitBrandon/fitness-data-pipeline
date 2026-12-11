"use client";
// Small animated pieces for Monster Finanzas.
import { useEffect, useRef, useState } from "react";
import { motion, useInView } from "motion/react";
import {
  ArrowLeftRight, Briefcase, Car, CircleDashed, CircleHelp, Gift, HeartPulse, House, Package, PartyPopper,
  PawPrint, PiggyBank, Repeat, Shirt, ShoppingCart, Tag, UtensilsCrossed, type LucideIcon,
} from "lucide-react";
import NumberFlow from "@number-flow/react";

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  House, ShoppingCart, UtensilsCrossed, Car, Repeat, PartyPopper, HeartPulse, Shirt, Package, Gift,
  CircleDashed, Briefcase, PiggyBank, ArrowLeftRight, Tag, CircleHelp, PawPrint,
};

export function CategoryIcon({ icon, size = 16 }: { icon: string | null | undefined; size?: number }) {
  const Icon = (icon && CATEGORY_ICONS[icon]) || Tag;
  return <Icon size={size} strokeWidth={2} />;
}

/** Counts up to the value the first time it is on screen. */
export function AnimatedEuros({ value, decimals = false, className, style }: {
  value: number; decimals?: boolean; className?: string; style?: React.CSSProperties;
}) {
  // rolls like an odometer: starts at 0 and moves to the value (and again whenever it changes)
  const [shown, setShown] = useState(0);
  useEffect(() => { const t = setTimeout(() => setShown(value), 150); return () => clearTimeout(t); }, [value]);
  const d = decimals ? 2 : 0;
  return (
    <NumberFlow value={shown} locales="es-ES" className={className} style={style}
      format={{ style: "currency", currency: "EUR", minimumFractionDigits: d, maximumFractionDigits: d }} />
  );
}

/**
 * Progress bar that behaves like a liquid: on hover the fill sloshes (a wave runs along
 * its edge and it wobbles), then settles. Fills up smoothly the first time it is seen.
 */
export function LiquidBar({ value, max, color, over = "#FF3B30", height = 10 }: {
  value: number; max: number; color: string; over?: string; height?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true });
  const [slosh, setSlosh] = useState(0);
  const pct = max > 0 ? Math.min(value / max, 1) : 0;
  const fill = value > max && max > 0 ? over : color;
  return (
    <div ref={ref} className="relative w-full rounded-full overflow-hidden"
      style={{ height, background: "var(--surface-2)" }}
      onMouseEnter={() => setSlosh(s => s + 1)} onTouchStart={() => setSlosh(s => s + 1)}>
      <motion.div className="absolute inset-y-0 left-0 rounded-full origin-left"
        style={{ background: `linear-gradient(90deg, ${fill}CC, ${fill})`, boxShadow: `0 0 10px ${fill}66` }}
        initial={{ width: 0 }} animate={{ width: inView ? `${pct * 100}%` : 0 }}
        transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}>
        <motion.div key={slosh} className="absolute inset-0"
          animate={slosh ? { scaleY: [1, 1.35, 0.8, 1.15, 0.95, 1], skewX: [0, -8, 6, -3, 1, 0] } : {}}
          transition={{ duration: 1.1, ease: "easeOut" }}>
          {/* wave running along the edge of the liquid */}
          <motion.svg className="absolute -right-3 top-0 h-full w-6" viewBox="0 0 24 10" preserveAspectRatio="none"
            animate={slosh ? { x: [0, -6, 4, -2, 0], opacity: [0, 1, 1, 0.6, 0] } : { opacity: 0 }}
            transition={{ duration: 1.1 }}>
            <path d="M0 5 Q6 0 12 5 T24 5 V10 H0 Z" fill={fill} />
          </motion.svg>
        </motion.div>
      </motion.div>
    </div>
  );
}

/** Re-mounts its chart on hover so the line draws again, then stays still. */
export function ReplayOnHover({ children, className, style }: {
  children: (key: number) => React.ReactNode; className?: string; style?: React.CSSProperties;
}) {
  const [key, setKey] = useState(0);
  const last = useRef(0);
  return (
    <div className={className} style={style} onMouseEnter={() => {
      if (Date.now() - last.current > 1500) { last.current = Date.now(); setKey(k => k + 1); }
    }}>
      {children(key)}
    </div>
  );
}

/** Donut of values (category shares): segments draw in one after another. */
export function Donut({ segments, size = 190, thickness = 26, children }: {
  segments: { key: string; value: number; color: string }[]; size?: number; thickness?: number; children?: React.ReactNode;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const inView = useInView(ref, { once: true });
  const r = (size - thickness) / 2, C = 2 * Math.PI * r;
  const total = segments.reduce((a, b) => a + b.value, 0) || 1;
  const gap = segments.length > 1 ? 3 : 0; // small gap between segments
  let start = 0;
  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <svg ref={ref} width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={thickness} />
        {segments.map((sg, i) => {
          const len = Math.max((sg.value / total) * C - gap, 0.5), offset = -start;
          start += (sg.value / total) * C;
          return (
            <motion.circle key={sg.key} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={sg.color} strokeWidth={thickness}
              strokeLinecap="butt" strokeDashoffset={offset}
              initial={{ strokeDasharray: `0 ${C}` }}
              animate={{ strokeDasharray: inView ? `${len} ${C - len}` : `0 ${C}` }}
              transition={{ duration: 0.9, delay: 0.1 + i * 0.07, ease: [0.22, 1, 0.36, 1] }} />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-8">{children}</div>
    </div>
  );
}

/** Small progress ring with a label inside (savings goals). */
export function Ring({ value, max, color, size = 64, children }: {
  value: number; max: number; color: string; size?: number; children?: React.ReactNode;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const inView = useInView(ref, { once: true });
  const t = 7, r = (size - t) / 2, C = 2 * Math.PI * r, pct = max > 0 ? Math.min(value / max, 1) : 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg ref={ref} width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={t} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={t} strokeLinecap="round"
          initial={{ strokeDasharray: `0 ${C}` }} animate={{ strokeDasharray: inView ? `${pct * C} ${C}` : `0 ${C}` }}
          transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }} />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-[11px] font-black" style={{ color: "var(--text-primary)" }}>{children}</div>
    </div>
  );
}

/** Colours for category charts: the theme's own accents first, then distinct hues. */
export const chartColors = (a: { main: string; light: string; hl: string; hl2: string }) =>
  [a.main, a.hl, a.light, a.hl2, "#8B5CF6", "#06B6D4", "#22C55E", "#F59E0B", "#EC4899", "#64748B"];
