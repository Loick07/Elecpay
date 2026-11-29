import type { Metadata } from "next";
import { Suspense } from "react";

import { JournalScreen } from "@/features/journal/journal-screen";
import { TeamPage } from "@/features/shell/team-page";
import { RequirePermission } from "@/lib/permissions/require-permission";

// Écran A10 des maquettes : journal d'activité (étape A8 du back-office). Réservé aux admins
// (`view_audit_log`) : le support voit « Accès refusé ».
export const metadata: Metadata = { title: "Journal d’activité" };

export default function JournalPage() {
  return (
    <TeamPage
      title="Journal d’activité"
      description="Toutes les actions sensibles de l’équipe, des clients et du système. Ce journal ne peut être ni modifié ni supprimé."
    >
      <RequirePermission capability="view_audit_log">
        <Suspense>
          <JournalScreen />
        </Suspense>
      </RequirePermission>
    </TeamPage>
  );
}
