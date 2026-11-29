import type { Metadata } from "next";
import { Suspense } from "react";

import { TransactionsScreen } from "@/features/transactions/transactions-screen";

// Écran A7 des maquettes : transactions (étape A5 du back-office).
export const metadata: Metadata = { title: "Transactions" };

export default function TransactionsPage() {
  return (
    <Suspense>
      <TransactionsScreen />
    </Suspense>
  );
}
