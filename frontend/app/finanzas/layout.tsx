import FinanceShell from "@/components/finance/FinanceShell";

export const metadata = { title: "Guarida Finanzas" };

export default function FinanzasLayout({ children }: { children: React.ReactNode }) {
  return <FinanceShell>{children}</FinanceShell>;
}
