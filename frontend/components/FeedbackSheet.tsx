"use client";
// "Buzón de mejoras": jot down an idea or something that is wrong, right when it happens.
import { useCallback, useEffect, useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Actions, Sheet, inputClass, inputStyle } from "@/components/finance/Sheet";
import { useBackClose } from "@/lib/useBackClose";
import { useTheme } from "@/lib/theme";
import { Note, feedbackApi } from "@/lib/feedback";

const KINDS: { key: Note["kind"]; label: string }[] = [{ key: "idea", label: "💡 Idea" }, { key: "fallo", label: "🐞 Algo falla" }, { key: "otro", label: "📝 Otra cosa" }];

export default function FeedbackSheet({ onClose }: { onClose: () => void }) {
  useBackClose(onClose);
  const { accents } = useTheme();
  const [text, setText] = useState("");
  const [kind, setKind] = useState<Note["kind"]>("idea");
  const [notes, setNotes] = useState<Note[]>([]);
  const [saving, setSaving] = useState(false);
  const load = useCallback(() => feedbackApi.list().then(setNotes).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);

  async function send() {
    setSaving(true);
    try { await feedbackApi.add(text, kind); setText(""); toast.success("Anotado en el buzón"); await load(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  }

  return (
    <Sheet title="Buzón de mejoras" onClose={onClose}>
      <p className="text-xs" style={{ color: "var(--text-muted)" }}>Apunta lo que se te ocurra o lo que falle, tal cual. Se queda guardado para revisarlo y arreglarlo.</p>
      <div className="flex gap-1.5">
        {KINDS.map(k => (
          <button key={k.key} onClick={() => setKind(k.key)} className="text-xs font-bold px-3 py-1.5 rounded-full"
            style={kind === k.key ? { background: accents.main, color: "#fff" } : { background: "var(--surface-2)", color: "var(--text-muted)" }}>{k.label}</button>
        ))}
      </div>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={3} placeholder="Ej.: el botón de escanear se queda pequeño en la lista…" className={inputClass} style={inputStyle} />
      <Actions onCancel={onClose} onSave={send} saving={saving} disabled={!text.trim()} saveLabel="Apuntar" />
      {notes.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>Lo que llevas apuntado</p>
          {notes.slice(0, 30).map(n => (
            <div key={n.note_id} className="flex items-start gap-2 rounded-xl p-2.5" style={{ background: "var(--surface-2)", opacity: n.done ? 0.5 : 1 }}>
              <button onClick={() => feedbackApi.done(n.note_id, !n.done).then(load)} aria-label={n.done ? "Marcar como pendiente" : "Marcar como hecho"}
                className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center mt-0.5" style={{ border: "2px solid var(--border-col)", background: n.done ? "#00C950" : "transparent", color: "#fff" }}>
                {n.done ? <Check size={13} /> : null}
              </button>
              <p className="flex-1 text-sm" style={{ color: "var(--text-primary)", textDecoration: n.done ? "line-through" : undefined }}>
                <span className="text-xs mr-1">{n.kind === "fallo" ? "🐞" : n.kind === "idea" ? "💡" : "📝"}</span>{n.text}
              </p>
              <button onClick={() => feedbackApi.remove(n.note_id).then(load)} aria-label="Borrar" style={{ color: "var(--text-muted)" }}><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
      )}
    </Sheet>
  );
}
