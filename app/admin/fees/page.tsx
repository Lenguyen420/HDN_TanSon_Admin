import type { Metadata } from "next";
import FinancePage from "@/components/finance/FinancePage";

export const metadata: Metadata = { title: "Theo dõi thu chi" };

export default function Page() {
  return <FinancePage />;
}
