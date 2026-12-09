"use client";
// Bottom sheet (phone) / dialog (desktop) for the Finanzas forms, plus small form helpers.
import { motion } from "motion/react";
import { X } from "lucide-react";

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center" style={{ background: "rgba(0,0,0,0.6)" }} onClick={onClose}>
      <motion.div className="w-full md:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl md:rounded-3xl p-5 space-y-3"
        style={{ background: "var(--surface)", border: "1px solid var(--border-col)" }}
        initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.25 }}
        onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-black" style={{ color: "var(--text-primary)" }}>{title}</h2>
          <button onClick={onClose} aria-label="Cerrar" style={{ color: "var(--text-muted)" }}><X size={20} /></button>
        </div>
        {children}
      </motion.div>
    </div>
  );
}

export const inputStyle: React.CSSProperties = {
  background: "var(--surface-2)", color: "var(--text-primary)", border: "1px solid var(--border-col)",
};

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-xs space-y-1" style={{ color: "var(--text-muted)" }}><span>{label}</span>{children}</label>;
}

export const inputClass = "w-full rounded-xl px-3 py-2.5 text-base outline-none";

export function Actions({ onCancel, onSave, saving, disabled, saveLabel = "Guardar", onDelete }: {
  onCancel: () => void; onSave: () => void; saving?: boolean; disabled?: boolean; saveLabel?: string; onDelete?: () => void;
}) {
  return (
    <div className="flex gap-2 pt-1">
      {onDelete && (
        <button onClick={onDelete} className="px-4 py-3 rounded-xl text-sm font-bold" style={{ ...inputStyle, color: "var(--c-hl2)" }}>Borrar</button>
      )}
      <button onClick={onCancel} className="flex-1 py-3 rounded-xl text-sm font-bold" style={inputStyle}>Cancelar</button>
      <button onClick={onSave} disabled={disabled || saving} className="flex-1 py-3 rounded-xl text-sm font-black disabled:opacity-50"
        style={{ background: "var(--c-main)", color: "#fff" }}>{saving ? "Guardando…" : saveLabel}</button>
    </div>
  );
}
