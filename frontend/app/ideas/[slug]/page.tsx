"use client";
import { useEffect } from "react";
import { notFound, useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import Markdown from "@/components/Markdown";
import { DOCS } from "@/content/ideas";

export default function DocPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  useEffect(() => { if (!localStorage.getItem("token")) router.replace("/login"); }, [router]);
  const doc = DOCS.find(d => d.slug === slug);
  if (!doc) notFound();
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 px-4 py-3" style={{ borderBottom: "1px solid var(--border-col)" }}>
        <div className="max-w-2xl mx-auto flex items-center gap-2">
          <Link href="/ideas" aria-label="Volver al cuaderno" className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: "var(--surface-2)", color: "var(--text-primary)" }}><ArrowLeft size={17} /></Link>
          <span className="text-sm font-bold truncate" style={{ color: "var(--text-muted)" }}>{doc.emoji} Cuaderno de ideas</span>
        </div>
      </header>
      <main className="max-w-2xl mx-auto px-5 py-6 pb-24"><Markdown>{doc.body}</Markdown></main>
    </div>
  );
}
