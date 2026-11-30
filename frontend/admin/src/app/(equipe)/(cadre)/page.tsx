import type { Metadata } from "next";

import { DashboardScreen } from "@/features/dashboard/dashboard-screen";

// Écran A1 des maquettes : tableau de bord, page d'accueil de l'équipe après connexion (étape A9).
export const metadata: Metadata = { title: "Tableau de bord" };

export default function HomePage() {
  return <DashboardScreen />;
}
