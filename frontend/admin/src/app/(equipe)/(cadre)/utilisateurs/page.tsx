import type { Metadata } from "next";
import { Suspense } from "react";

import { UsersScreen } from "@/features/users/users-screen";

// Écran A2 des maquettes : liste des utilisateurs (étape A3 du back-office).
export const metadata: Metadata = { title: "Utilisateurs" };

export default function UtilisateursPage() {
  return (
    <Suspense>
      <UsersScreen />
    </Suspense>
  );
}
