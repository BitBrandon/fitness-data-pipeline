"use client";
// The Guarida's monster, doing something in its den for each module (original drawings, theme colours):
//  - fit:      lifts a barbell, trembles, strains at the top… and drops it
//  - finanzas: studies a chart that goes up, his eye turns into a coin, and he locks coins in a safe
//  - compra:   pushes a shopping cart and throws groceries in
// Used as a faint backdrop on the home cards and big in the entry animation and the login.
import { motion } from "motion/react";

export type SceneKind = "fit" | "finanzas" | "compra";
/** How the monster feels: it follows how you are doing (goal met, budget exceeded, shelves empty...). */
export type Mood = "normal" | "happy" | "worried" | "angry";

const T = 4.2; // seconds per loop
const loop = (times: number[]) => ({ duration: T, repeat: Infinity, ease: "easeInOut" as const, times });
const limb = { stroke: "var(--c-light)", strokeWidth: 6.5, strokeLinecap: "round" as const, fill: "none" };

function Defs() {
  return (
    <defs>
      <linearGradient id="mBody" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style={{ stopColor: "var(--c-light)" }} />
        <stop offset="1" style={{ stopColor: "var(--c-main)" }} />
      </linearGradient>
      <radialGradient id="mCave" cx="0.5" cy="0.6" r="0.7">
        <stop offset="0" style={{ stopColor: "var(--c-main)", stopOpacity: 0.28 }} />
        <stop offset="1" style={{ stopColor: "var(--c-main)", stopOpacity: 0 }} />
      </radialGradient>
    </defs>
  );
}

/** The den: a rocky arch behind the monster and the floor he stands on. */
function Cave() {
  return (
    <g>
      <path d="M12 128 V62 Q12 8 80 8 Q148 8 148 62 V128 Z" fill="url(#mCave)" />
      <path d="M12 128 V62 Q12 8 80 8 Q148 8 148 62 V128" fill="none" stroke="var(--c-light)" strokeOpacity="0.3" strokeWidth="3" strokeLinejoin="round" />
      <path d="M22 40 l5 -3 M134 34 l6 2 M30 90 l4 2 M128 80 l5 -2" stroke="var(--c-light)" strokeOpacity="0.25" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="80" cy="127" rx="64" ry="4.5" fill="#000" opacity="0.35" />
    </g>
  );
}

/**
 * The monster's head (cyclops, 48×48 box). `look` moves the pupil over time, `squint` closes the lid
 * (0 = open, 1 = shut) and `blink` makes him blink every few seconds. `eye` replaces the iris.
 */
function Head({ look, squint = 0, brow, mouth, eye, mood = "normal" }: {
  look?: { x: number[]; y: number[]; times: number[] }; squint?: number;
  brow?: React.ReactNode; mouth?: React.ReactNode; eye?: React.ReactNode; mood?: Mood;
}) {
  const stroke = { stroke: "var(--c-light)", strokeWidth: 2.7, strokeLinecap: "round" as const, fill: "none" };
  if (!brow && mood === "happy") brow = <path d="M15.5 17.5 Q24 12.5 32.5 17.5" {...stroke} />;
  if (!brow && mood === "angry") brow = <path d="M13.5 15 L22 20.5 M34.5 15 L26 20.5" {...stroke} strokeWidth={3.2} />;
  if (!mouth && mood === "angry") mouth = <path d="M15 42 Q24 35.5 33 42" stroke="var(--c-hl)" strokeWidth="2" strokeLinecap="round" fill="none" />;
  if (!brow && mood === "worried") brow = <path d="M14.5 21 L21 16.5 M33.5 21 L27 16.5" {...stroke} />;
  if (!mouth && mood === "happy") mouth = <path d="M14 36.5 Q24 47 34 36.5 Z" fill="#0A0A0A" stroke="var(--c-hl)" strokeWidth="1.8" strokeLinejoin="round" />;
  if (!mouth && mood === "worried") mouth = <path d="M15 40.5 Q19.5 36.5 24 40.5 T33 40.5" stroke="var(--c-hl)" strokeWidth="1.9" strokeLinecap="round" fill="none" />;
  return (
    <g>
      <polygon points="13,18 8,4 18,14" fill="var(--c-main)" />
      <polygon points="35,18 40,4 30,14" fill="var(--c-main)" />
      <polygon points="12,15 9.5,7 15,13" fill="var(--c-light)" opacity="0.6" />
      <ellipse cx="24" cy="28" rx="16" ry="14" fill="url(#mBody)" />
      <ellipse cx="24" cy="25" rx="8.4" ry="7.4" fill="#0A0A0A" />
      {eye ?? (
        <>
          <ellipse cx="24" cy="25" rx="5.8" ry="5.8" fill="var(--c-hl)" />
          <motion.g animate={look ? { x: look.x, y: look.y } : {}} transition={look ? { duration: T, repeat: Infinity, ease: "easeInOut", times: look.times } : undefined}>
            <circle cx="24" cy="25" r="3.1" fill="#0A0A0A" />
            <circle cx="25.6" cy="23.4" r="1.2" fill="#fff" opacity="0.9" />
          </motion.g>
        </>
      )}
      {/* eyelid: shut a little when straining, and a quick blink now and then */}
      <motion.ellipse cx="24" cy="25" rx="8.6" ry="7.6" fill="var(--c-main)" style={{ transformOrigin: "24px 18px" }}
        animate={{ scaleY: [squint, squint, 1, squint, squint, squint] }}
        transition={{ duration: 3.1, repeat: Infinity, times: [0, 0.86, 0.9, 0.94, 0.97, 1] }} />
      {mouth ?? <path d="M14 38 L17 43 L20 38 L23 43 L26 38 L29 43 L32 38" stroke="var(--c-hl)" strokeWidth="1.9" strokeLinejoin="round" fill="none" />}
      {brow ?? <path d="M15.5 19 Q24 14.5 32.5 19" stroke="var(--c-light)" strokeWidth="2.7" strokeLinecap="round" fill="none" />}
    </g>
  );
}

const Torso = ({ x = 58, y = 78, w = 44, h = 36 }: { x?: number; y?: number; w?: number; h?: number }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx="16" fill="url(#mBody)" />
    <ellipse cx={x + w / 2} cy={y + h * 0.6} rx={w * 0.27} ry={h * 0.3} fill="#fff" opacity="0.1" />
  </g>
);
const Feet = ({ cx = 80 }: { cx?: number }) => (
  <g fill="var(--c-light)">
    <rect x={cx - 16} y="110" width="12" height="14" rx="5" />
    <rect x={cx + 4} y="110" width="12" height="14" rx="5" />
    <ellipse cx={cx - 10} cy="124.5" rx="9" ry="3.5" fill="var(--c-main)" />
    <ellipse cx={cx + 10} cy="124.5" rx="9" ry="3.5" fill="var(--c-main)" />
  </g>
);
const Hand = ({ x, y }: { x: number; y: number }) => <circle cx={x} cy={y} r="5.2" fill="var(--c-light)" stroke="var(--c-main)" strokeWidth="1" />;

// ── FIT ──────────────────────────────────────────────────────────────────────────
/** Confetti when he is happy, a drop of cold sweat when he is worried. */
function MoodFx({ mood }: { mood: Mood }) {
  if (mood === "happy") {
    const colors = ["var(--c-hl)", "var(--c-light)", "#ffffff", "#00E060", "#FF6B35"];
    return (
      <g>
        {Array.from({ length: 12 }, (_, i) => (
          <motion.rect key={i} x={14 + ((i * 37) % 132)} y="-4" width="4.5" height="7" rx="1" fill={colors[i % colors.length]}
            animate={{ y: [0, 120], rotate: [0, 260 + i * 20], opacity: [0, 1, 1, 0] }}
            transition={{ duration: 2.6 + (i % 4) * 0.4, repeat: Infinity, delay: (i * 0.23) % 2.4, ease: "easeIn" }} />
        ))}
      </g>
    );
  }
  if (mood === "angry") {   // steam puffing out of his horns
    return (
      <g>
        {[0, 1].map(k => (
          <motion.circle key={k} cx={k ? 112 : 50} cy="30" r="4" fill="#FF3B30"
            animate={{ y: [0, -22], opacity: [0.8, 0], scale: [0.6, 1.8] }} transition={{ duration: 1.5, repeat: Infinity, delay: k * 0.6 }} />
        ))}
      </g>
    );
  }
  if (mood === "worried") {
    return <motion.path d="M118 24 q4 7.5 0 12 q-4 -4.5 0 -12z" fill="#7DD3FC" animate={{ y: [0, 10, 0], opacity: [0, 1, 0] }} transition={{ duration: 2.2, repeat: Infinity }} />;
  }
  return null;
}

function Fit() {
  // bar height over time: from the chest, up slowly (shaking), strains at the top, fails and drops
  const t = [0, 0.18, 0.3, 0.4, 0.48, 0.56, 0.64, 0.72, 0.8, 0.86, 1];
  const ys = [74, 52, 38, 34, 37, 33, 36, 40, 84, 76, 74];
  const shake = [0, 0, -0.8, 1, -1.4, 1.4, -1.8, 1.8, 0, 0, 0];
  const arm = (side: -1 | 1, y: number) => `M${80 + side * 15} 88 Q${80 + side * 40} ${(88 + y) / 2 + 16} ${80 + side * 42} ${y + 3}`;
  const tr = loop(t);
  const strain = <V,>(a: V, b: V): V[] => t.map((_, i) => (i >= 2 && i <= 7 ? b : a));
  return (
    <>
      <Cave />
      {/* legs + torso bend a little under the weight */}
      <motion.g style={{ transformOrigin: "80px 124px" }} animate={{ scaleY: [1, 0.99, 0.97, 0.96, 0.95, 0.96, 0.95, 0.96, 1.03, 1, 1] }} transition={tr}>
        <Feet />
        <Torso />
        <motion.path {...limb} animate={{ d: ys.map(y => arm(-1, y)) }} transition={tr} />
        <motion.path {...limb} animate={{ d: ys.map(y => arm(1, y)) }} transition={tr} />
        {/* head: trembles more and more, brow and mouth show the effort */}
        <motion.g animate={{ x: shake }} transition={tr}>
          <g transform="translate(56 28) scale(1.05)">
            <Head squint={0.35}
              brow={<motion.path stroke="var(--c-light)" strokeWidth="2.8" strokeLinecap="round" fill="none"
                animate={{ d: strain("M15.5 19 Q24 14.5 32.5 19", "M15 15.5 Q24 22 33 15.5") }} transition={tr} />}
              mouth={<motion.path stroke="var(--c-hl)" strokeWidth="1.9" strokeLinejoin="round" fill="none"
                animate={{ d: strain("M14 38 L17 43 L20 38 L23 43 L26 38 L29 43 L32 38", "M14 39 L17 41 L20 39 L23 41 L26 39 L29 41 L32 39") }} transition={tr} />} />
          </g>
        </motion.g>
      </motion.g>
      {/* sweat flies off while he strains */}
      {[108, 52].map((x, i) => (
        <motion.path key={x} d={`M${x} 40 q3.2 6 0 9.5 q-3.2 -3.5 0 -9.5z`} fill="#7DD3FC"
          animate={{ opacity: strain(0, 1).map((v, k) => (k % 2 === i ? v : 0)), y: strain(0, 9) }} transition={tr} />
      ))}
      <motion.g animate={{ y: ys.map(y => y - 74) }} transition={tr}>
        <rect x="6" y="71.5" width="148" height="5" rx="2.5" fill="#d7d7de" />
        {[14, 26].map((x, i) => <rect key={x} x={x} y={56 - i * 2} width="9" height={37 + i * 4} rx="3.2" fill="var(--c-hl)" opacity={i ? 1 : 0.85} />)}
        {[125, 137].map((x, i) => <rect key={x} x={x} y={52 + i * 2} width="9" height={45 - i * 4} rx="3.2" fill="var(--c-hl)" opacity={i ? 0.85 : 1} />)}
        <Hand x={38} y={74} /><Hand x={122} y={74} />
      </motion.g>
      {/* dust when the bar hits the floor */}
      {[24, 136].map(x => (
        <motion.ellipse key={x} cx={x} cy="122" rx="8" ry="2.5" fill="#fff"
          animate={{ opacity: [0, 0, 0, 0, 0, 0, 0, 0, 0.4, 0, 0], scaleX: [0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 1.8, 2.4, 0.4] }} transition={tr} />
      ))}
    </>
  );
}

// ── FINANZAS ─────────────────────────────────────────────────────────────────────
function Finanzas({ mood }: { mood: Mood }) {
  const t = [0, 0.1, 0.5, 0.58, 0.68, 0.9, 1];
  const tr = loop(t);
  return (
    <>
      <Cave />
      {/* the chart board */}
      <g>
        <rect x="88" y="14" width="58" height="42" rx="5" fill="#101014" stroke="var(--c-light)" strokeWidth="2.2" />
        {[26, 36, 46].map(y => <line key={y} x1="94" x2="140" y1={y} y2={y} stroke="#ffffff1f" />)}
        <motion.path d="M94 50 L104 42 L112 46 L122 32 L130 36 L140 22" fill="none" stroke="#00E060" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
          animate={{ pathLength: [0, 0, 1, 1, 1, 0, 0] }} transition={tr} />
        <motion.path d="M133 21 L141 21 L141 29" fill="none" stroke="#00E060" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
          animate={{ opacity: [0, 0, 0, 1, 1, 0, 0] }} transition={tr} />
      </g>
      {/* the safe */}
      <motion.g style={{ transformOrigin: "122px 112px" }}
        animate={{ scale: [1, 1, 1, 1.05, 1, 1, 1] }} transition={tr}>
        <rect x="98" y="76" width="50" height="46" rx="5" fill="#26262f" stroke="var(--c-hl)" strokeWidth="2.4" />
        <rect x="104" y="82" width="38" height="34" rx="3" fill="#1b1b22" stroke="#ffffff22" />
        <rect x="116" y="73" width="14" height="4" rx="2" fill="#000" />
        <circle cx="123" cy="99" r="9.5" fill="#2f2f3a" stroke="var(--c-hl)" strokeWidth="1.6" />
        <motion.g style={{ transformOrigin: "123px 99px" }} animate={{ rotate: 360 }} transition={{ duration: 6, repeat: Infinity, ease: "linear" }}>
          {[0, 90, 180, 270].map(a => <line key={a} x1="123" y1="91.5" x2="123" y2="94" stroke="var(--c-hl)" strokeWidth="1.8" strokeLinecap="round" transform={`rotate(${a} 123 99)`} />)}
        </motion.g>
        <rect x="136" y="96" width="4" height="10" rx="2" fill="var(--c-hl)" />
      </motion.g>
      {/* coin from the hand into the slot */}
      <motion.g animate={{ x: [0, 0, 0, 8, 26, 30, 30], y: [0, 0, 0, -16, -22, -4, -4], opacity: [0, 0, 1, 1, 1, 0, 0], scale: [0.7, 0.7, 1, 1, 1, 0.7, 0.7] }} transition={tr}>
        <circle cx="86" cy="84" r="5.4" fill="#FFD600" stroke="#B8860B" strokeWidth="1.1" />
        <text x="86" y="87" textAnchor="middle" fontSize="7.4" fontWeight="900" fill="#7a5a00">€</text>
      </motion.g>
      {/* the monster */}
      <Feet cx={48} />
      <Torso x={28} y={80} w={40} h={34} />
      <path {...limb} d="M64 90 Q76 92 86 84" />
      <Hand x={86} y={84} />
      <path {...limb} d="M33 92 Q22 98 26 108" />
      <g transform="translate(24 32)">
        <Head mood={mood} look={{ x: [0, 0, 2.2, 2.4, 1, 0, 0], y: [0, 0, -1.8, -2, 0, 0, 0], times: t }} brow={mood !== "normal" ? undefined : <motion.path stroke="var(--c-light)" strokeWidth="2.7" strokeLinecap="round" fill="none"
          animate={{ d: ["M15.5 19 Q24 14.5 32.5 19", "M15.5 18 Q24 16 32.5 18", "M15.5 16.5 Q24 12 32.5 16.5", "M15.5 15.5 Q24 11 32.5 15.5", "M15.5 17 Q24 13 32.5 17", "M15.5 19 Q24 14.5 32.5 19", "M15.5 19 Q24 14.5 32.5 19"] }} transition={tr} />}
          eye={
            <>
              <ellipse cx="24" cy="25" rx="5.8" ry="5.8" fill="var(--c-hl)" />
              <motion.g animate={{ x: [0, 0, 2.2, 2.4, 1, 0, 0], y: [0, 0, -1.8, -2, 0, 0, 0], opacity: [1, 1, 1, 0, 0, 1, 1] }} transition={tr}>
                <circle cx="24" cy="25" r="3.1" fill="#0A0A0A" /><circle cx="25.6" cy="23.4" r="1.2" fill="#fff" opacity="0.9" />
              </motion.g>
              {/* the eye turns into a coin when the chart peaks */}
              <motion.g animate={{ opacity: [0, 0, 0, 1, 1, 0, 0], scale: [0.4, 0.4, 0.4, 1.15, 1, 0.4, 0.4] }} transition={tr} style={{ transformOrigin: "24px 25px" }}>
                <circle cx="24" cy="25" r="6.6" fill="#FFD600" stroke="#B8860B" strokeWidth="1" />
                <text x="24" y="28.6" textAnchor="middle" fontSize="9.6" fontWeight="900" fill="#7a5a00">€</text>
              </motion.g>
            </>
          } />
      </g>
    </>
  );
}

// ── COMPRA ───────────────────────────────────────────────────────────────────────
function Compra({ mood }: { mood: Mood }) {
  const ITEMS = [
    { c: "#FF3B30", d: 0, shape: "apple" }, { c: "#FFD600", d: 0.18, shape: "box" }, { c: "#7DD3FC", d: 0.36, shape: "bottle" },
  ];
  const tr = loop([0, 0.12, 0.26, 0.4, 0.55, 0.9, 1]);
  return (
    <>
      <Cave />
      {/* shelf with the groceries he grabs from */}
      <rect x="14" y="52" width="40" height="4" rx="2" fill="var(--c-light)" opacity="0.55" />
      <rect x="14" y="84" width="40" height="4" rx="2" fill="var(--c-light)" opacity="0.55" />
      <rect x="20" y="56" width="9" height="26" rx="2" fill="#ffffff22" /><rect x="33" y="62" width="14" height="20" rx="2" fill="#ffffff1c" />
      {/* the monster pushes the cart: leans and steps */}
      <motion.g animate={{ x: [0, 0, 1.5, 3, 3, 0, 0], rotate: [0, 0, 1, 1.5, 1, 0, 0] }} transition={tr} style={{ transformOrigin: "60px 124px" }}>
        <Feet cx={62} />
        <Torso x={42} y={80} w={40} h={34} />
        <motion.path {...limb} animate={{ d: ["M74 90 Q92 88 98 84", "M74 90 Q92 88 98 84", "M74 90 Q88 70 96 62", "M74 90 Q92 80 98 80", "M74 90 Q92 88 98 84", "M74 90 Q92 88 98 84", "M74 90 Q92 88 98 84"] }} transition={tr} />
        <path {...limb} d="M48 92 Q38 98 42 108" />
        <g transform="translate(40 32)"><Head mood={mood} look={{ x: [0, -1.5, -2, 1.2, 2.4, 1.5, 0], y: [0, -1, -1, -1.4, 0, 0, 0], times: [0, 0.12, 0.26, 0.4, 0.55, 0.9, 1] }}
          brow={mood !== "normal" ? undefined : <path d="M15.5 18 Q24 15 32.5 18" stroke="var(--c-light)" strokeWidth="2.7" strokeLinecap="round" fill="none" />} /></g>
      </motion.g>
      {/* groceries fly from the shelf into the cart */}
      {ITEMS.map(it => (
        <motion.g key={it.shape}
          animate={{ x: [0, 18, 52, 84, 86, 86], y: [0, -26, -34, -4, 12, 12], rotate: [0, 90, 200, 320, 360, 360], opacity: [0, 1, 1, 1, 1, 0] }}
          transition={{ duration: T * 0.62, repeat: Infinity, repeatDelay: T * 0.38, ease: "easeInOut", delay: it.d * T }}>
          {it.shape === "apple" && <circle cx="30" cy="70" r="6" fill={it.c} />}
          {it.shape === "box" && <rect x="24" y="64" width="12" height="12" rx="2" fill={it.c} />}
          {it.shape === "bottle" && <rect x="26" y="62" width="7" height="17" rx="3" fill={it.c} />}
        </motion.g>
      ))}
      {/* the cart */}
      <motion.g animate={{ x: [0, 0, 1.5, 3, 3, 0, 0] }} transition={tr}>
        <path d="M100 68 L150 68 L143 104 L106 104 Z" fill="var(--c-hl)" opacity="0.95" />
        <path d="M100 68 H150 M104 80 H147 M106 92 H145" stroke="#00000033" strokeWidth="1.6" />
        <path d="M94 56 L103 56 L110 104 L146 104" fill="none" stroke="#d7d7de" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        {[114, 138].map(x => (
          <motion.g key={x} style={{ transformOrigin: `${x}px 115px` }} animate={{ rotate: 360 }} transition={{ duration: 1.2, repeat: Infinity, ease: "linear" }}>
            <circle cx={x} cy="115" r="6.2" fill="#d7d7de" /><circle cx={x} cy="115" r="2" fill="#555" /><line x1={x} y1="109" x2={x} y2="121" stroke="#555" strokeWidth="1.4" />
          </motion.g>
        ))}
      </motion.g>
    </>
  );
}

export default function MonsterScene({ kind, size = 160, mood = "normal" }: { kind: SceneKind; size?: number; mood?: Mood }) {
  return (
    <svg width={size} height={size * 0.8125} viewBox="0 0 160 130" fill="none" aria-hidden>
      <Defs />
      {kind === "fit" && <Fit />}
      {kind === "finanzas" && <Finanzas mood={mood} />}
      {kind === "compra" && <Compra mood={mood} />}
      <MoodFx mood={mood} />
    </svg>
  );
}
