import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BillDetail } from "@/features/bills/bill-detail";

// Écran A6 des maquettes : détail d'une facture (étape A4 du back-office).
export const metadata: Metadata = { title: "Facture" };

export default async function FacturePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9][0-9]{0,9}$/.test(id)) notFound();
  return <BillDetail id={Number(id)} />;
}
