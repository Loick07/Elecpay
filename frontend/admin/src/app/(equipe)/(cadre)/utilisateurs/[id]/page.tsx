import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { UserDetail } from "@/features/users/user-detail";

// Écran A3 des maquettes : détail d'un utilisateur (étape A3 du back-office).
export const metadata: Metadata = { title: "Utilisateur" };

export default async function UtilisateurPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9][0-9]{0,9}$/.test(id)) notFound();
  return <UserDetail id={Number(id)} />;
}
