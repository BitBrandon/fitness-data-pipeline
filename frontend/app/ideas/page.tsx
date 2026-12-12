"use client";
// Cuaderno de ideas: documents to read inside the Guarida (game ideas, notes...).
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { ChevronRight, Lightbulb } from "lucide-react";
import BackToApp from "@/components/launcher/BackToApp";
import FeedbackSheet from "@/components/FeedbackSheet";
import { DOCS } from "@/content/ideas";

export default function IdeasPage() {
  const router = useRouter();
  const [notes, setNotes] = useState(false);
  useEffect(() => { if (!localStorage.getItem("token")) router.replace("/login"); }, [router]);
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 px-4 py-3" style={{ borderBottom: "1px solid var(--border-col)" }}>
        <div className="max-w-2xl mx-auto flex items-center gap-2"><BackToApp variant="icon" /><span className="text-base font-black" style={{ color: "var(--text-primary)" }}>Cuaderno de ideas</span></div>
      </header>
      <main className="max-w-2xl mx-auto px-4 py-5 space-y-3 pb-24">
        {DOCS.map((d, i) => (
          <motion.div key={d.slug} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }}>
            <Link href={`/ideas/${d.slug}`} className="flex items-center gap-4 rounded-2xl p-4" style={{ background: "var(--surface)", border: "1px solid var(--border-col)" }}>
              <span className="text-3xl">{d.emoji}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-base font-black" style={{ color: "var(--text-primary)" }}>{d.title}</span>
                <span className="block text-sm" style={{ color: "var(--text-muted)" }}>{d.summary}</span>
                <span className="block text-[11px] mt-1" style={{ color: "var(--text-muted)" }}>Actualizado el {new Date(`${d.updated}T12:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "long" })}</span>
              </span>
              <ChevronRight size={18} style={{ color: "var(--text-muted)" }} />
            </Link>
          </motion.div>
        ))}
        <button onClick={() => setNotes(true)} className="w-full flex items-center gap-3 rounded-2xl p-4 text-left" style={{ background: "var(--surface)", border: "1px dashed var(--border-col)" }}>
          <Lightbulb size={22} style={{ color: "var(--c-hl)" }} />
          <span><span className="block text-sm font-bold" style={{ color: "var(--text-primary)" }}>Apuntar una idea</span><span className="block text-xs" style={{ color: "var(--text-muted)" }}>Va al buzón; luego lo pasamos a un documento.</span></span>
        </button>
      </main>
      {notes && <FeedbackSheet onClose={() => setNotes(false)} />}
    </div>
  );
}
