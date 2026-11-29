import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { TransactionDetail } from "@/features/transactions/transaction-detail";

// Écran A8 des maquettes : détail et rapprochement d'une transaction (étape A5 du back-office).
export const metadata: Metadata = { title: "Transaction" };

export default async function TransactionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9][0-9]{0,9}$/.test(id)) notFound();
  return <TransactionDetail id={Number(id)} />;
}
