"use client";

// Écran A9 « Notifications » (maquette `Notifications.dc.html`) : annonces envoyées par l'équipe et
// alertes automatiques reçues par les clients dans l'application.
// - « Nouvelle annonce » : admin seulement (`send_announcement`) ; le support voit le reste ;
// - « Alertes automatiques » : à côté ;
// - « Annonces envoyées et programmées » : en dessous, avec le taux de lecture.
import { usePermissions } from "@/lib/permissions/permissions";

import { TeamPage } from "../shell/team-page";
import { AlertSettingsCard } from "./alert-settings";
import { AnnouncementComposer } from "./announcement-composer";
import { AnnouncementsTable } from "./announcements-table";

export function NotificationsScreen() {
  const permissions = usePermissions();
  return (
    <TeamPage
      title="Notifications"
      description="Annonces envoyées par l’équipe et alertes automatiques reçues par les clients dans l’application"
    >
      <div className="flex flex-wrap items-start gap-4">
        {permissions.can("send_announcement") ? (
          <AnnouncementComposer />
        ) : permissions.ready ? (
          <p className="bg-surface-2 text-ink-muted flex-[2_1_520px] rounded-md p-4 text-[13px] leading-5">
            L’envoi d’annonces est réservé aux administrateurs. Vous voyez ici les annonces envoyées
            et l’état des alertes automatiques.
          </p>
        ) : null}
        <AlertSettingsCard />
      </div>
      <AnnouncementsTable />
    </TeamPage>
  );
}
