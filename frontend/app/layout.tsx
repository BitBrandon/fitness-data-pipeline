import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/lib/theme";
import { SettingsProvider } from "@/lib/settings";
import { ModuleTransitionProvider } from "@/components/launcher/ModuleTransition";
import AppToaster from "@/components/AppToaster";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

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
    <html lang="es" className={`${geist.variable} h-full`} data-theme="dark">
      <body className="min-h-full">
        <ThemeProvider><SettingsProvider><ModuleTransitionProvider>{children}</ModuleTransitionProvider><AppToaster /></SettingsProvider></ThemeProvider>
      </body>
    </html>
  );
}
