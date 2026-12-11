import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Instrument_Sans } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/lib/theme";
import { SettingsProvider } from "@/lib/settings";
import { ModuleTransitionProvider } from "@/components/launcher/ModuleTransition";
import AppToaster from "@/components/AppToaster";

// Display font with character (titles, big numbers) + a friendly, readable body font
const display = Bricolage_Grotesque({ variable: "--font-display", subsets: ["latin"], axes: ["opsz"] });
const body = Instrument_Sans({ variable: "--font-body", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Monster App",
  description: "Tu app personal: salud y entrenos (Monster Fit), y más módulos en camino",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#8B0057",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${display.variable} ${body.variable} h-full`} data-theme="dark">
      <body className="min-h-full">
        <div className="app-bg" aria-hidden />
        <ThemeProvider><SettingsProvider><ModuleTransitionProvider>{children}</ModuleTransitionProvider><AppToaster /></SettingsProvider></ThemeProvider>
      </body>
    </html>
  );
}
