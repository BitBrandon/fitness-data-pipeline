"use client";
// Renders a Markdown document with the Guarida's look (headings, tables, quotes, lists).
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export default function Markdown({ children }: { children: string }) {
  return (
    <div className="space-y-3 text-[15px] leading-relaxed" style={{ color: "var(--text-primary)" }}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
        h1: ({ children }) => <h1 className="text-3xl font-black leading-tight">{children}</h1>,
        h2: ({ children }) => <h2 className="text-xl font-black pt-4" style={{ color: "var(--c-hl)" }}>{children}</h2>,
        h3: ({ children }) => <h3 className="text-lg font-black pt-2">{children}</h3>,
        p: ({ children }) => <p>{children}</p>,
        strong: ({ children }) => <strong className="font-bold" style={{ color: "var(--text-primary)" }}>{children}</strong>,
        a: ({ href, children }) => <a href={href} className="underline" style={{ color: "var(--c-hl)" }}>{children}</a>,
        ul: ({ children }) => <ul className="list-disc pl-5 space-y-1.5">{children}</ul>,
        ol: ({ children }) => <ol className="list-decimal pl-5 space-y-2">{children}</ol>,
        blockquote: ({ children }) => <blockquote className="rounded-xl px-4 py-3 text-sm" style={{ background: "var(--surface-2)", borderLeft: "3px solid var(--c-main)", color: "var(--text-muted)" }}>{children}</blockquote>,
        table: ({ children }) => <div className="overflow-x-auto rounded-xl" style={{ border: "1px solid var(--border-col)" }}><table className="w-full text-sm">{children}</table></div>,
        th: ({ children }) => <th className="text-left px-3 py-2 font-bold" style={{ background: "var(--surface-2)" }}>{children}</th>,
        td: ({ children }) => <td className="px-3 py-2 align-top" style={{ borderTop: "1px solid var(--border-col)" }}>{children}</td>,
        hr: () => <hr style={{ borderColor: "var(--border-col)" }} />,
      }}>{children}</ReactMarkdown>
    </div>
  );
}
