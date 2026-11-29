import type { Metadata } from "next";

import { NotificationsScreen } from "@/features/announcements/notifications-screen";

// Écran A9 des maquettes : notifications, annonces et alertes automatiques (étape A7 du back-office).
export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return <NotificationsScreen />;
}
