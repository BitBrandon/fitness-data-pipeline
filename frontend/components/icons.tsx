// Lucide icons for sections and themes (replaces the old emojis).
import {
  Bug, Circle, Dumbbell, UtensilsCrossed, Flame, Flower2, Footprints, HeartPulse, LayoutDashboard, Moon, Scale, Sun,
  type LucideIcon,
} from "lucide-react";
import type { Theme } from "@/lib/theme";

const SECTION_ICONS: Record<string, LucideIcon> = {
  "/dashboard": LayoutDashboard,
  "/sleep": Moon,
  "/activity": Footprints,
  "/heart-rate": HeartPulse,
  "/workouts": Dumbbell,
  "/meals": UtensilsCrossed,
  "/body": Scale,
  "/debug": Bug,
};

export function SectionIcon({ href, size = 18, className }: { href: string; size?: number; className?: string }) {
  const Icon = SECTION_ICONS[href] ?? Circle;
  return <Icon size={size} className={className} strokeWidth={2} />;
}

const THEME_ICONS: Record<Theme, LucideIcon> = { dark: Moon, rojo: Flame, light: Sun, sakura: Flower2 };

export function ThemeIcon({ theme, size = 16 }: { theme: Theme; size?: number }) {
  const Icon = THEME_ICONS[theme];
  return <Icon size={size} strokeWidth={2} />;
}
