"use client";
// Entry animation from the Monster App home into a module:
// the tapped card grows to fill the screen, the page changes underneath, then the
// curtain fades out over the module. Lives in the root layout so it survives navigation.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import MonsterScene, { type SceneKind } from "@/components/launcher/MonsterScenes";

type Rect = { top: number; left: number; width: number; height: number };
type Entry = { href: string; title: string; accent: string; scene: SceneKind; from: Rect };
type Phase = "grow" | "wait" | "reveal";

const Ctx = createContext<{ enter: (e: Entry) => void }>({ enter: () => {} });
export const useModuleTransition = () => useContext(Ctx);

const EASE = [0.22, 1, 0.36, 1] as const;
const CAPTION: Record<SceneKind, string> = { fit: "Calentando…", finanzas: "Contando monedas…", compra: "Llenando el carro…" };

export function ModuleTransitionProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [entry, setEntry] = useState<Entry | null>(null);
  const [phase, setPhase] = useState<Phase>("grow");
  const safety = useRef<ReturnType<typeof setTimeout> | null>(null);

  const enter = useCallback((e: Entry) => {
    router.prefetch(e.href);
    setPhase("grow");
    setEntry(e);
  }, [router]);

  // The module page is on screen: let the curtain go
  useEffect(() => {
    if (entry && phase === "wait" && pathname === entry.href) {
      const t = setTimeout(() => setPhase("reveal"), 1900);  // let the monster do his thing before revealing
      return () => clearTimeout(t);
    }
  }, [pathname, entry, phase]);

  // Never leave the screen covered if navigation fails
  useEffect(() => {
    if (!entry) return;
    safety.current = setTimeout(() => setPhase("reveal"), 6000);
    return () => { if (safety.current) clearTimeout(safety.current); };
  }, [entry]);

  return (
    <Ctx.Provider value={{ enter }}>
      {children}
      <AnimatePresence onExitComplete={() => { setEntry(null); setPhase("grow"); }}>
        {entry && phase !== "reveal" && (
          <motion.div
            key={entry.href}
            className="fixed z-[100] overflow-hidden flex items-center justify-center"
            style={{ background: `radial-gradient(120% 90% at 50% 40%, ${entry.accent} 0%, var(--bg-solid) 75%)` }}
            initial={{ ...entry.from, borderRadius: 24 }}
            animate={{ top: 0, left: 0, width: "100vw", height: "100dvh", borderRadius: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.7, ease: "easeOut" } }}
            transition={{ duration: 1.0, ease: EASE }}
            onAnimationComplete={() => {
              if (phase === "grow") { setPhase("wait"); router.push(entry.href); }
            }}
          >
            <motion.div className="flex flex-col items-center gap-3"
              initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.3, duration: 0.7, ease: EASE }}>
              <MonsterScene kind={entry.scene} size={300} />
              <span className="text-2xl font-black uppercase tracking-[0.25em] text-white"
                style={{ textShadow: "0 0 10px var(--c-main), 0 0 30px var(--c-glow)" }}>
                {entry.title}
              </span>
              <motion.span className="text-sm text-white/80" initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 0.5, 1] }} transition={{ delay: 0.8, duration: 1.6, repeat: Infinity }}>
                {CAPTION[entry.scene]}
              </motion.span>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </Ctx.Provider>
  );
}
