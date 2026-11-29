import type { Metadata } from "next";
import { Suspense } from "react";

import { MetersScreen } from "@/features/meters/meters-screen";

// Écran A4 des maquettes : compteurs (étape A6 du back-office).
export const metadata: Metadata = { title: "Compteurs" };

export default function CompteursPage() {
  return (
    <Suspense>
      <MetersScreen />
    </Suspense>
  );
}
