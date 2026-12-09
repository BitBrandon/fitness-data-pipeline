"use client";
// Toasts ("Entreno guardado", "Sin conexión"...) following the app theme.
import { Toaster } from "sonner";
import { useTheme } from "@/lib/theme";

export default function AppToaster() {
  const { theme } = useTheme();
  const light = theme === "light" || theme === "sakura";
  return (
    <Toaster position="top-center" theme={light ? "light" : "dark"} richColors closeButton
      toastOptions={{ style: { borderRadius: 16 } }} />
  );
}
