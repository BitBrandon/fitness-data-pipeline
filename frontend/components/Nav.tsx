"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutGrid, LogOut, RefreshCw, Settings } from "lucide-react";
import MonsterLogo from "./MonsterLogo";
import { SectionIcon, ThemeIcon } from "./icons";
import { useTheme, THEME_META } from "@/lib/theme";
import { useSettings } from "@/lib/settings";

function NavItem({ href, label, active }: { href: string; label: string; active: boolean }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all"
      style={active ? {
        background: "var(--c-active-bg)",
        border: "1px solid var(--c-active-brd)",
        color: "var(--text-primary)",
      } : {
        border: "1px solid transparent",
        color: "var(--text-muted)",
      }}
    >
      <SectionIcon href={href} size={18} className="shrink-0" />
      <span className="font-medium">{label}</span>
      {active && <span className="ml-auto w-1.5 h-1.5 rounded-full" style={{ background: "var(--c-hl)" }} />}
    </Link>
  );
}

export default function Nav({ username, onSync, onLogout }: {
  username: string;
  onSync: () => void;
  onLogout: () => void;
}) {
  const pathname = usePathname();
  const { theme, toggle } = useTheme();
  const { visibleSections, openSettings } = useSettings();

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className="hidden md:flex flex-col w-56 min-h-screen fixed left-0 top-0 z-20"
        style={{ background: "var(--bg-nav)", borderRight: "1px solid var(--border-col)" }}
      >
        {/* Logo */}
        <Link href="/" title="Volver a Monster App" className="flex items-center gap-2.5 px-4 py-5 group" style={{ borderBottom: "1px solid var(--border-col)" }}>
          <MonsterLogo size={30} />
          <div>
            <span className="block text-sm font-black uppercase tracking-widest leading-none"
              style={{ color: "var(--text-primary)", textShadow: "0 0 6px var(--c-main), 0 0 14px var(--c-main), 0 0 28px var(--c-main), 0 0 50px var(--c-glow)" }}>
              Monster
            </span>
            <span className="block text-xs font-black uppercase tracking-[0.3em] leading-none"
              style={{ color: "var(--c-hl)", textShadow: "0 0 6px var(--c-hl), 0 0 14px var(--c-glow)" }}>
              Fit
            </span>
          </div>
          <LayoutGrid size={15} className="ml-auto opacity-40 group-hover:opacity-100 transition-opacity" style={{ color: "var(--text-muted)" }} />
        </Link>

        {/* Nav links */}
        <nav className="flex-1 px-3 py-4 space-y-1">
          {visibleSections.map(s => (
            <NavItem key={s.href} href={s.href} label={s.label} active={pathname === s.href || pathname.startsWith(s.href + "/")} />
          ))}
        </nav>

        {/* User + actions */}
        <div className="px-3 py-4 space-y-2" style={{ borderTop: "1px solid var(--border-col)" }}>
          <button
            onClick={onSync}
            className="w-full text-xs px-3 py-2 rounded-xl transition-colors"
            style={{ background: "var(--c-active-bg)", border: "1px solid var(--c-active-brd)", color: "var(--text-primary)" }}
          >
            <span className="inline-flex items-center gap-1.5"><RefreshCw size={13} /> Sincronizar datos</span>
          </button>
          <div className="flex items-center justify-between px-1">
            <span className="text-xs" style={{ color: "var(--text-muted)" }}>@{username}</span>
            <div className="flex items-center gap-2">
              <button
                onClick={toggle}
                className="text-sm hover:opacity-80 transition-opacity"
                title={THEME_META[theme].nextLabel}
              >
                <ThemeIcon theme={theme} />
              </button>
              <button
                onClick={openSettings}
                className="text-sm hover:opacity-80 transition-opacity"
                title="Ajustes"
                style={{ color: "var(--text-muted)" }}
              >
                <Settings size={16} />
              </button>
              <button
                onClick={onLogout}
                className="text-xs transition-colors px-2 py-1 rounded-lg"
                style={{ color: "var(--text-muted)", border: "1px solid var(--border-col)" }}
                onMouseEnter={e => (e.currentTarget.style.color = "#FF3B30")}
                onMouseLeave={e => (e.currentTarget.style.color = "var(--text-muted)")}
              >
                <span className="inline-flex items-center gap-1"><LogOut size={12} /> Salir</span>
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header
        className="md:hidden fixed top-0 left-0 right-0 z-20 h-12 flex items-center justify-between px-4"
        style={{ background: "var(--bg-nav)", borderBottom: "1px solid var(--border-col)" }}
      >
        <Link href="/" className="flex items-center gap-2" title="Volver a Monster App">
          <MonsterLogo size={24} />
          <span className="text-sm font-black uppercase tracking-widest"
            style={{ color: "var(--text-primary)", textShadow: "0 0 6px var(--c-main), 0 0 16px var(--c-main), 0 0 30px var(--c-glow)" }}>
            Monster <span style={{ color: "var(--c-hl)", textShadow: "0 0 6px var(--c-hl), 0 0 12px var(--c-glow)" }}>Fit</span>
          </span>
        </Link>
        <div className="flex items-center gap-4" style={{ color: "var(--text-muted)" }}>
          <button onClick={toggle} title={THEME_META[theme].nextLabel}><ThemeIcon theme={theme} size={18} /></button>
          <button onClick={openSettings} title="Ajustes"><Settings size={18} /></button>
          <button onClick={onSync} title="Sincronizar"><RefreshCw size={17} /></button>
          <button onClick={onLogout} title="Salir" style={{ color: "#FF3B30" }}><LogOut size={17} /></button>
        </div>
      </header>

    </>
  );
}
