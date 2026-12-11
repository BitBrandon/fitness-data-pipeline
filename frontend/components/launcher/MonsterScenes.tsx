"use client";
// The Monster mascot doing something for each module (original drawings, theme colours):
//  - fit:    lifts a barbell, struggles at the top and drops it
//  - finanzas: watches a chart go up and his eye turns into a coin
//  - compra: drops groceries into a shopping cart
// Used as a faint background on the home cards and big on the entry animation.
import { motion } from "motion/react";

export type SceneKind = "fit" | "finanzas" | "compra";

const T = 3.6; // seconds per loop
const loop = { duration: T, repeat: Infinity, ease: "easeInOut" as const };

/** The cyclops head from the logo (48×48 box). `eye` replaces the iris, `brow` the eyebrow. */
function Face({ eye, brow }: { eye?: React.ReactNode; brow?: React.ReactNode }) {
  return (
    <g>
      <polygon points="13,18 8,4 18,14" fill="var(--c-main)" />
      <polygon points="35,18 40,4 30,14" fill="var(--c-main)" />
      <ellipse cx="24" cy="28" rx="16" ry="14" fill="var(--c-main)" />
      <ellipse cx="24" cy="25" rx="8" ry="7" fill="#0A0A0A" />
      {eye ?? (
        <>
          <ellipse cx="24" cy="25" rx="5.5" ry="5.5" fill="var(--c-hl)" />
          <ellipse cx="24" cy="25" rx="3" ry="3" fill="#0A0A0A" />
          <circle cx="26" cy="23" r="1.2" fill="white" opacity="0.9" />
        </>
      )}
      <path d="M14 38 L17 43 L20 38 L23 43 L26 38 L29 43 L32 38" stroke="var(--c-hl)" strokeWidth="1.8" strokeLinejoin="round" fill="none" />
      {brow ?? <path d="M16 19 Q24 15 32 19" stroke="var(--c-light)" strokeWidth="2.5" strokeLinecap="round" fill="none" />}
    </g>
  );
}

const body = "var(--c-main)";
const limb = { stroke: "var(--c-light)", strokeWidth: 6, strokeLinecap: "round" as const, fill: "none" };

function Fit() {
  // bar height over time: chest → up → strains → drops
  const ys = [76, 30, 30, 34, 30, 33, 76, 76];
  const times = [0, 0.3, 0.42, 0.5, 0.58, 0.66, 0.78, 1];
  const arm = (side: -1 | 1, y: number) => `M${80 + side * 16} 96 L${80 + side * 46} ${y + 4}`;
  const tr = { ...loop, times };
  return (
    <>
      {/* torso + legs */}
      <rect x="60" y="86" width="40" height="38" rx="14" fill={body} />
      <rect x="64" y="118" width="12" height="10" rx="4" fill="var(--c-light)" />
      <rect x="84" y="118" width="12" height="10" rx="4" fill="var(--c-light)" />
      {/* arms follow the bar */}
      <motion.path {...limb} initial={false} animate={{ d: ys.map(y => arm(-1, y)) }} transition={tr} />
      <motion.path {...limb} initial={false} animate={{ d: ys.map(y => arm(1, y)) }} transition={tr} />
      {/* head squashes and shakes while it struggles */}
      <motion.g style={{ transformOrigin: "80px 90px" }} initial={false}
        animate={{ x: [0, 0, -1.2, 1.2, -1.2, 1.2, 0, 0], scaleY: [1, 1, 0.96, 0.96, 0.95, 0.96, 1, 1] }} transition={tr}>
        <g transform="translate(56 22) scale(1.05)">
          <Face brow={<motion.path stroke="var(--c-light)" strokeWidth="2.5" strokeLinecap="round" fill="none" initial={false}
            animate={{ d: ["M16 19 Q24 15 32 19", "M16 19 Q24 15 32 19", "M16 16 Q24 22 32 16", "M16 16 Q24 22 32 16", "M16 16 Q24 22 32 16", "M16 16 Q24 22 32 16", "M16 20 Q24 17 32 20", "M16 19 Q24 15 32 19"] }} transition={tr} />} />
        </g>
        {/* sweat */}
        <motion.path d="M104 36 q3 6 0 9 q-3 -3 0 -9z" fill="#7DD3FC" initial={false}
          animate={{ opacity: [0, 0, 1, 0, 1, 0, 0, 0], y: [0, 0, 0, 8, 0, 8, 0, 0] }} transition={tr} />
      </motion.g>
      {/* barbell */}
      <motion.g initial={false} animate={{ y: ys.map(y => y - 76) }} transition={tr}>
        <rect x="8" y="73" width="144" height="5" rx="2.5" fill="#cfcfd6" />
        {[16, 28].map(x => <rect key={x} x={x} y="58" width="8" height="35" rx="3" fill="var(--c-hl)" opacity={x === 16 ? 0.85 : 1} />)}
        {[124, 136].map(x => <rect key={x} x={x} y="58" width="8" height="35" rx="3" fill="var(--c-hl)" opacity={x === 136 ? 0.85 : 1} />)}
      </motion.g>
    </>
  );
}

function Finanzas() {
  const t = { ...loop, times: [0, 0.15, 0.6, 0.72, 0.9, 1] };
  return (
    <>
      <rect x="52" y="86" width="34" height="38" rx="13" fill={body} />
      <path d="M84 100 L104 94" {...limb} />
      <g transform="translate(26 26) scale(1.0)">
        <Face eye={
          <>
            <ellipse cx="24" cy="25" rx="5.5" ry="5.5" fill="var(--c-hl)" />
            <motion.ellipse cx="24" cy="25" rx="3" ry="3" fill="#0A0A0A" initial={false} animate={{ opacity: [1, 1, 1, 0, 0, 1] }} transition={t} />
            {/* eye turns into a coin when the chart is at the top */}
            <motion.g initial={false} animate={{ opacity: [0, 0, 0, 1, 1, 0], scale: [0.4, 0.4, 0.4, 1.1, 1, 0.4] }} transition={t} style={{ transformOrigin: "24px 25px" }}>
              <circle cx="24" cy="25" r="6.2" fill="#FFD600" stroke="#B8860B" strokeWidth="1" />
              <text x="24" y="28.4" textAnchor="middle" fontSize="9" fontWeight="900" fill="#7a5a00">€</text>
            </motion.g>
          </>
        } />
      </g>
      {/* screen */}
      <rect x="84" y="18" width="70" height="52" rx="6" fill="#101014" stroke="var(--c-light)" strokeWidth="2.5" />
      <rect x="112" y="70" width="14" height="8" fill="var(--c-light)" />
      <rect x="104" y="78" width="30" height="4" rx="2" fill="var(--c-light)" />
      {[32, 44, 56].map(y => <line key={y} x1="92" x2="146" y1={y} y2={y} stroke="#ffffff22" strokeWidth="1" />)}
      <motion.path d="M92 62 L104 52 L114 57 L126 40 L138 44 L146 28" fill="none" stroke="#00E060" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
        initial={false} animate={{ pathLength: [0, 0, 1, 1, 1, 0] }} transition={t} />
      <motion.path d="M138 27 L147 27 L147 36" fill="none" stroke="#00E060" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
        initial={false} animate={{ opacity: [0, 0, 0, 1, 1, 0] }} transition={t} />
    </>
  );
}

function Compra() {
  const items = [
    { x: 100, color: "#FF3B30", shape: "apple", delay: 0 },
    { x: 118, color: "#FFD600", shape: "box", delay: 0.22 },
    { x: 109, color: "#7DD3FC", shape: "bottle", delay: 0.44 },
  ];
  return (
    <>
      <rect x="22" y="88" width="34" height="36" rx="13" fill={body} />
      <motion.path {...limb} d="M54 96 L72 78" initial={false} animate={{ d: ["M54 96 L72 78", "M54 96 L76 70", "M54 96 L72 78"] }} transition={{ duration: 1.2, repeat: Infinity }} />
      <g transform="translate(0 20) scale(1.0)"><Face /></g>
      {/* groceries falling into the cart */}
      {items.map(it => (
        <motion.g key={it.x} initial={false}
          animate={{ y: [-6, -6, 44, 44], opacity: [0, 1, 1, 0] }}
          transition={{ duration: T, repeat: Infinity, ease: "easeIn", delay: it.delay, times: [0, 0.05, 0.38, 0.42] }}>
          {it.shape === "apple" && <circle cx={it.x} cy="40" r="7" fill={it.color} />}
          {it.shape === "box" && <rect x={it.x - 7} y="33" width="14" height="14" rx="2" fill={it.color} />}
          {it.shape === "bottle" && <rect x={it.x - 4} y="30" width="8" height="20" rx="3" fill={it.color} />}
        </motion.g>
      ))}
      {/* cart bounces when things land */}
      <motion.g initial={false} animate={{ rotate: [0, 0, -3, 2, 0, 0], y: [0, 0, 2, 0, 0, 0] }}
        transition={{ duration: T, repeat: Infinity, times: [0, 0.38, 0.45, 0.55, 0.65, 1] }} style={{ transformOrigin: "110px 110px" }}>
        <path d="M80 70 L146 70 L138 104 L90 104 Z" fill="var(--c-hl)" opacity="0.95" />
        <path d="M70 60 L80 60 L90 104 L140 104" fill="none" stroke="#cfcfd6" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="96" cy="114" r="6" fill="#cfcfd6" />
        <circle cx="132" cy="114" r="6" fill="#cfcfd6" />
      </motion.g>
    </>
  );
}

export default function MonsterScene({ kind, size = 160 }: { kind: SceneKind; size?: number }) {
  return (
    <svg width={size} height={size * 0.8125} viewBox="0 0 160 130" fill="none" aria-hidden>
      {kind === "fit" && <Fit />}
      {kind === "finanzas" && <Finanzas />}
      {kind === "compra" && <Compra />}
    </svg>
  );
}
