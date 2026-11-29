import type { Metadata } from "next";
import { Suspense } from "react";

import { BillsScreen } from "@/features/bills/bills-screen";

// Écran A5 des maquettes : factures (étape A4 du back-office).
export const metadata: Metadata = { title: "Factures" };

export default function FacturesPage() {
  return (
    <Suspense>
      <BillsScreen />
    </Suspense>
  );
}
