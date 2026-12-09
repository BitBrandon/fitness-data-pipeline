"use client";
import { createContext, useContext, useEffect, useState, useCallback } from "react";

export type SectionKey = "dashboard" | "sleep" | "activity" | "heart-rate" | "workouts" | "meals" | "body";

export type Section = {
  key: SectionKey;
  label: string;
  icon: string;
  href: string;
  locked?: boolean; // cannot be hidden
};

export const ALL_SECTIONS: Section[] = [
  { key: "dashboard",  label: "Inicio",    icon: "⊞",  href: "/dashboard",  locked: true },
  { key: "sleep",      label: "Sueño",     icon: "🌙",  href: "/sleep" },
  { key: "activity",   label: "Actividad", icon: "👟",  href: "/activity" },
  { key: "heart-rate", label: "Pulso",     icon: "❤️",  href: "/heart-rate" },
  { key: "workouts",   label: "Entrenos",  icon: "💪",  href: "/workouts" },
  { key: "meals",      label: "Comidas",   icon: "🍽️",  href: "/meals" },
  { key: "body",       label: "Cuerpo",    icon: "⚖️",  href: "/body" },
];

export type Settings = {
  visibleSections: SectionKey[];
  stepGoal: number;
  calGoal: number;
  sleepGoalH: number;
  kcalIntakeGoal: number;     // calories eaten per day (calGoal is calories burned)
  seenSections: SectionKey[]; // sections that existed last time: new ones start visible
};

export const DEFAULT_SETTINGS: Settings = {
  visibleSections: ["dashboard", "sleep", "activity", "heart-rate", "workouts", "meals", "body"],
  stepGoal: 8000,
  calGoal: 2000,
  sleepGoalH: 8,
  kcalIntakeGoal: 2500,
  seenSections: ALL_SECTIONS.map(s => s.key),
};

type SettingsCtx = {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  visibleSections: Section[];
  settingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
};

const Ctx = createContext<SettingsCtx>({
  settings: DEFAULT_SETTINGS,
  update: () => {},
  visibleSections: ALL_SECTIONS,
  settingsOpen: false,
  openSettings: () => {},
  closeSettings: () => {},
});

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("app_settings");
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<Settings>;
        // Sections added after the user saved their settings start visible
        const seen = parsed.seenSections ?? ["dashboard", "sleep", "activity", "heart-rate", "workouts", "body"];
        const added = ALL_SECTIONS.map(s => s.key).filter(k => !seen.includes(k));
        const visible = [...(parsed.visibleSections ?? DEFAULT_SETTINGS.visibleSections), ...added];
        setSettings({ ...DEFAULT_SETTINGS, ...parsed, visibleSections: visible, seenSections: ALL_SECTIONS.map(s => s.key) });
      }
    } catch {}
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings(prev => {
      const next = { ...prev, ...patch };
      localStorage.setItem("app_settings", JSON.stringify(next));
      return next;
    });
  }, []);

  const visibleSections = ALL_SECTIONS.filter(s =>
    s.locked || settings.visibleSections.includes(s.key)
  );

  return (
    <Ctx.Provider value={{
      settings,
      update,
      visibleSections,
      settingsOpen,
      openSettings:  () => setSettingsOpen(true),
      closeSettings: () => setSettingsOpen(false),
    }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSettings() { return useContext(Ctx); }
