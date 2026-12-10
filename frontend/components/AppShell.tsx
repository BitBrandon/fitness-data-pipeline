"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import Nav from "./Nav";
import BottomNav from "./BottomNav";
import BotGuide from "./BotGuide";
import SettingsModal from "./SettingsModal";
import SyncModal from "./SyncModal";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const username = typeof window !== "undefined" ? (localStorage.getItem("username") ?? "") : "";
  const [syncOpen, setSyncOpen] = useState(false);

  function logout() {
    localStorage.removeItem("token");
    localStorage.removeItem("username");
    router.replace("/login");
  }

  return (
    <div className="min-h-screen" style={{ background: "var(--bg)" }}>
      <Nav
        username={username}
        onSync={() => setSyncOpen(true)}
        onLogout={logout}
      />
      <motion.div className="md:pl-56 pt-12 md:pt-0 pb-28 md:pb-0"
        initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}>
        {children}
      </motion.div>
      <BottomNav onSync={() => setSyncOpen(true)} />
      <BotGuide />
      <SettingsModal />
      <SyncModal
        open={syncOpen}
        onClose={() => setSyncOpen(false)}
        onDone={() => window.location.reload()}
      />
    </div>
  );
}
