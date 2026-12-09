"use client";
// Small animated pieces for Monster Finanzas.
import { useEffect, useRef, useState } from "react";
import { animate, motion, useInView } from "motion/react";
import {
  ArrowLeftRight, Briefcase, Car, CircleDashed, CircleHelp, Gift, HeartPulse, House, Package, PartyPopper,
  PiggyBank, Repeat, Shirt, ShoppingCart, Tag, UtensilsCrossed, type LucideIcon,
} from "lucide-react";
import { euros } from "@/lib/finance";

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  House, ShoppingCart, UtensilsCrossed, Car, Repeat, PartyPopper, HeartPulse, Shirt, Package, Gift,
  CircleDashed, Briefcase, PiggyBank, ArrowLeftRight, Tag, CircleHelp,
};

export function CategoryIcon({ icon, size = 16 }: { icon: string | null | undefined; size?: number }) {
  const Icon = (icon && CATEGORY_ICONS[icon]) || Tag;
  return <Icon size={size} strokeWidth={2} />;
}

/** Counts up to the value the first time it is on screen. */
export function AnimatedEuros({ value, decimals = false, className, style }: {
  value: number; decimals?: boolean; className?: string; style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!inView) return;
    const controls = animate(0, value, { duration: 1.1, ease: [0.22, 1, 0.36, 1], onUpdate: setShown });
    return () => controls.stop();
  }, [inView, value]);
  return <span ref={ref} className={className} style={style}>{euros(shown, decimals)}</span>;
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
