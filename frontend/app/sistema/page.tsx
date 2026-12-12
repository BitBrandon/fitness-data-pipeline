"use client";
// Guarida: system status (admin), my account, settings and user management (admin).
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { KeyRound, Loader2, LogOut, RefreshCw, Settings, ShieldCheck, UserPlus, Unlock } from "lucide-react";
import { toast } from "sonner";
import BackToApp from "@/components/launcher/BackToApp";
import ThemePicker from "@/components/ThemePicker";
import SettingsModal, { PasswordSection } from "@/components/SettingsModal";
import { useSettings } from "@/lib/settings";
import { useTheme } from "@/lib/theme";
import { AdminUser, Status, adminApi } from "@/lib/admin";
import FeedbackSheet from "@/components/FeedbackSheet";
import { extraApi } from "@/lib/extra";

const card = { background: "var(--surface)", border: "1px solid var(--border-col)" };
const input = { background: "var(--surface-2)", color: "var(--text-primary)", border: "1px solid var(--border-col)" };
const inputClass = "w-full rounded-xl px-3 py-2.5 text-base outline-none";

function Dot({ ok }: { ok: boolean | null }) {
  const color = ok === null ? "#8F85A6" : ok ? "#00C950" : "#FF3B30";
  return <span className="w-2.5 h-2.5 rounded-full shrink-0 mt-1.5" style={{ background: color, boxShadow: ok ? `0 0 8px ${color}` : undefined }} />;
}

function Section({ title, children, delay = 0 }: { title: string; children: React.ReactNode; delay?: number }) {
  return (
    <motion.section className="rounded-2xl p-4 space-y-3" style={card} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.45 }}>
      <p className="text-xs font-bold uppercase tracking-[0.12em]" style={{ color: "var(--text-muted)" }}>{title}</p>
      {children}
    </motion.section>
  );
}

export default function SistemaPage() {
  const router = useRouter();
  const { accents } = useTheme();
  const { openSettings } = useSettings();
  const [me, setMe] = useState<{ username: string; role: "admin" | "user" } | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [checking, setChecking] = useState(false);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [form, setForm] = useState({ username: "", password: "", share: false });
  const [adding, setAdding] = useState(false);
  const [notes, setNotes] = useState(false);
  const [injury, setInjury] = useState("");
  useEffect(() => { extraApi.getInjury().then(setInjury).catch(() => {}); }, []);
  async function saveInjury() {
    try { setInjury(await extraApi.setInjury(injury)); toast.success(injury.trim() ? "Lesión anotada: el coach lo tendrá en cuenta" : "Sin lesión"); }
    catch (e) { toast.error((e as Error).message); }
  }

  const loadStatus = useCallback(async (refresh = false) => {
    setChecking(true);
    try { setStatus(await adminApi.status(refresh)); } catch (e) { toast.error((e as Error).message); }
    finally { setChecking(false); }
  }, []);
  const loadUsers = useCallback(() => adminApi.users().then(setUsers).catch(() => {}), []);

  useEffect(() => {
    if (!localStorage.getItem("token")) { router.replace("/login"); return; }
    adminApi.me().then(m => {
      setMe(m);
      if (m.role === "admin") { loadStatus(); loadUsers(); }
    }).catch(() => {});
  }, [router, loadStatus, loadUsers]);

  function logout() { localStorage.removeItem("token"); localStorage.removeItem("username"); router.replace("/login"); }

  async function addUser() {
    setAdding(true);
    try {
      await adminApi.createUser(form.username, form.password, form.share);
      toast.success(`Usuario «${form.username.trim().toLowerCase()}» creado`);
      setForm({ username: "", password: "", share: false }); loadUsers();
    } catch (e) { toast.error((e as Error).message); }
    finally { setAdding(false); }
  }
  async function resetPassword(u: AdminUser) {
    const pw = window.prompt(`Nueva contraseña para ${u.username} (mínimo 10 caracteres). Se cerrará su sesión en todos sus dispositivos.`);
    if (!pw) return;
    try { await adminApi.setPassword(u.username, pw); toast.success(`Contraseña de ${u.username} cambiada`); }
    catch (e) { toast.error((e as Error).message); }
  }
  async function unlock(u: AdminUser) {
    try { const r = await adminApi.unlock(u.username); toast.success(r.unlocked ? `${u.username} desbloqueado` : `${u.username} no tenía bloqueos`); loadStatus(true); }
    catch (e) { toast.error((e as Error).message); }
  }

  const isAdmin = me?.role === "admin";
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 px-4 py-3" style={{ borderBottom: "1px solid var(--border-col)" }}>
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2"><BackToApp variant="icon" /><span className="text-base font-black" style={{ color: "var(--text-primary)" }}>Sistema y ajustes</span></div>
          <ThemePicker compact />
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-5 space-y-4 pb-24">
        {isAdmin && (
          <Section title="Estado de la Guarida">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-bold flex items-center gap-2" style={{ color: status?.all_ok ? "#00C950" : status ? "#FF9F0A" : "var(--text-muted)" }}>
                {status ? (status.all_ok ? <><ShieldCheck size={18} /> Todo en orden</> : <>{status.problems} aviso(s)</>) : "Comprobando…"}
              </p>
              <button onClick={() => loadStatus(true)} disabled={checking} className="text-xs font-bold px-3 py-1.5 rounded-full flex items-center gap-1.5 disabled:opacity-60"
                style={{ background: "var(--surface-2)", color: "var(--text-primary)" }}>
                {checking ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Comprobar ahora
              </button>
            </div>
            <div className="space-y-2.5">
              {status?.checks.map(c => (
                <div key={c.key} className="flex gap-3">
                  <Dot ok={c.ok} />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{c.label}</p>
                    <p className="text-xs break-words" style={{ color: c.ok === false ? "#FF6B5E" : "var(--text-muted)" }}>{c.detail}</p>
                  </div>
                </div>
              ))}
            </div>
            {status && <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>Comprobado a las {new Date(status.checked_at).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}</p>}
          </Section>
        )}

        <Section title="Mi cuenta" delay={0.05}>
          <p className="text-sm" style={{ color: "var(--text-primary)" }}>
            Has entrado como <b>{me?.username ?? "…"}</b>{isAdmin && <span className="ml-2 text-[11px] font-bold px-2 py-0.5 rounded-full" style={{ background: "var(--c-hl)", color: "#1a1200" }}>administrador</span>}
          </p>
          <PasswordSection />
          <div className="space-y-1.5">
            <p className="text-[10px] uppercase tracking-widest font-semibold" style={{ color: "var(--c-main)" }}>Lesión o limitación actual</p>
            <div className="flex gap-2">
              <input value={injury} onChange={e => setInjury(e.target.value)} onKeyDown={e => e.key === "Enter" && saveInjury()} placeholder="Ej.: esguince de tobillo, sin pádel" className={inputClass} style={input} />
              <button onClick={saveInjury} className="px-4 rounded-xl text-sm font-black" style={{ background: accents.main, color: "#fff" }}>Guardar</button>
            </div>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>El coach la tiene en cuenta y se ve en tu panel de Fit. Vacío = sin lesión.</p>
          </div>
          <button onClick={() => setNotes(true)} className="w-full flex items-center justify-between py-2.5 px-3 rounded-xl text-sm" style={{ ...input }}>
            <span>💡 Buzón de mejoras (apuntar ideas o fallos)</span><span style={{ color: "var(--text-muted)" }}>→</span>
          </button>
          <button onClick={openSettings} className="w-full flex items-center justify-between py-2.5 px-3 rounded-xl text-sm" style={{ ...input }}>
            <span className="flex items-center gap-2"><Settings size={16} /> Ajustes de Guarida Fit (objetivos y secciones)</span><span style={{ color: "var(--text-muted)" }}>→</span>
          </button>
          <button onClick={logout} className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-bold" style={{ ...input, color: "#FF3B30" }}><LogOut size={16} /> Cerrar sesión</button>
        </Section>

        {isAdmin && (
          <Section title="Usuarios" delay={0.1}>
            <div className="space-y-2">
              {users.map(u => (
                <div key={u.username} className="flex items-center gap-2 rounded-xl p-2.5" style={{ background: "var(--surface-2)" }}>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>{u.username} <span className="text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>· {u.role === "admin" ? "administrador" : "usuario"}</span></p>
                    <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>Hogar: {u.household}</p>
                  </div>
                  <button onClick={() => resetPassword(u)} aria-label={`Cambiar la contraseña de ${u.username}`} title="Cambiar su contraseña" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: "var(--surface)", color: accents.hl }}><KeyRound size={15} /></button>
                  <button onClick={() => unlock(u)} aria-label={`Desbloquear a ${u.username}`} title="Quitar bloqueos de inicio de sesión" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: "var(--surface)", color: "var(--text-muted)" }}><Unlock size={15} /></button>
                </div>
              ))}
            </div>
            <div className="rounded-xl p-3 space-y-2" style={{ background: "var(--surface-2)" }}>
              <p className="text-xs font-bold flex items-center gap-1.5" style={{ color: "var(--text-primary)" }}><UserPlus size={14} /> Añadir a alguien (por ejemplo, Emma)</p>
              <input value={form.username} onChange={e => setForm(f => ({ ...f, username: e.target.value }))} placeholder="Usuario (ej. emma)" autoCapitalize="none" className={inputClass} style={input} />
              <input type="password" value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} placeholder="Contraseña (mín. 10)" autoComplete="new-password" className={inputClass} style={input} />
              <label className="flex items-center gap-2 text-xs" style={{ color: "var(--text-muted)" }}>
                <input type="checkbox" checked={form.share} onChange={e => setForm(f => ({ ...f, share: e.target.checked }))} className="w-4 h-4" />
                Compartir TODO Finanzas y la lista de la compra conmigo (ve mis cuentas). Déjalo sin marcar: la cuenta compartida llegará aparte
              </label>
              <button onClick={addUser} disabled={adding || form.username.trim().length < 3 || form.password.length < 10} className="w-full py-2.5 rounded-xl text-sm font-black disabled:opacity-50"
                style={{ background: accents.main, color: "#fff" }}>{adding ? "Creando…" : "Crear usuario"}</button>
            </div>
          </Section>
        )}
      </main>
      <SettingsModal />
      {notes && <FeedbackSheet onClose={() => setNotes(false)} />}
    </div>
  );
}
