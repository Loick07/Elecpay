import type { Metadata } from "next";
import { Suspense } from "react";

import { SettingsScreen } from "@/features/settings/settings-screen";

// Écran A11 des maquettes : paramètres et rôles (étape A8 du back-office).
export const metadata: Metadata = { title: "Paramètres et rôles" };

export default function ParametresPage() {
  return (
    <Suspense>
      <SettingsScreen />
    </Suspense>
  );
}
