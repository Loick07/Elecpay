// Libellés de l'écran Notifications (maquette A9) : annonces de l'équipe et alertes automatiques.
// Dates à l'heure de Brazzaville (module des formats). Push sur le téléphone : phase 2.
import type { components } from "@/lib/api/schema";
import { formatDecimal, formatPercent } from "@/lib/format";

type Audience = components["schemas"]["Audience"];
type AlertSettings = components["schemas"]["AlertSettingsPublic"];

export const announcementsKeys = {
  all: ["admin", "announcements"] as const,
  list: (page: number) => ["admin", "announcements", "list", page] as const,
  audience: (audience: Audience, target: string | number | null) =>
    ["admin", "announcements", "audience", audience, target] as const,
  districts: ["admin", "announcements", "districts"] as const,
  alerts: ["admin", "alert-settings"] as const,
};

/** Limites du backend (`AnnouncementCreate`) : elles font foi sur la maquette (60 / 200). */
export const TITLE_LIMITS = { min: 3, max: 120 } as const;
export const BODY_LIMITS = { min: 10, max: 500 } as const;
/** Programmation : de 5 minutes à 90 jours (backend : `MIN_DELAY`, `MAX_DELAY`). */
export const MIN_DELAY_MS = 5 * 60 * 1000;
export const MAX_DELAY_MS = 90 * 24 * 60 * 60 * 1000;

export const AUDIENCES: readonly { value: Audience; label: string; hint: string }[] = [
  { value: "all", label: "Tous les clients", hint: "Tous les comptes clients actifs." },
  {
    value: "overdue",
    label: "Factures en retard",
    hint: "Titulaires et payeurs délégués des foyers qui ont une facture en retard.",
  },
  {
    value: "district",
    label: "Un quartier",
    hint: "Tous les membres des foyers du quartier, d’après l’adresse des foyers.",
  },
  { value: "client", label: "Un client", hint: "Recherche par nom ou par téléphone." },
];

/** « 13 clients », « 1 client ». */
export function clientsText(count: number): string {
  return `${formatDecimal(count, 0)} ${count > 1 ? "clients" : "client"}`;
}

/** Taux de lecture : « 74 % », « — » tant qu'elle n'est pas envoyée. */
export function readRateText(percent: number | null): string {
  return percent === null ? "—" : formatPercent(Math.round(percent));
}

const BRAZZAVILLE_OFFSET_MS = 60 * 60 * 1000; // UTC+1, sans heure d'été

/** Saisie d'un champ `datetime-local` (heure de Brazzaville) → instant UTC ; `null` si illisible. */
export function brazzavilleToUtc(local: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match.map(Number);
  return new Date(Date.UTC(year!, month! - 1, day!, hour!, minute!) - BRAZZAVILLE_OFFSET_MS);
}

/** Instant → valeur d'un champ `datetime-local` à l'heure de Brazzaville (« 2026-11-30T09:00 »). */
export function utcToBrazzaville(instant: Date): string {
  const local = new Date(instant.getTime() + BRAZZAVILLE_OFFSET_MS);
  return local.toISOString().slice(0, 16);
}

/** Pourquoi une date de programmation est refusée (mêmes bornes que le backend), ou `null`. */
export function scheduleError(when: Date | null, now: Date): string | null {
  if (!when) return "Choisissez la date et l’heure de l’envoi.";
  if (when.getTime() < now.getTime() + MIN_DELAY_MS) {
    return "Programmez l’annonce au moins 5 minutes à l’avance (ou envoyez-la maintenant).";
  }
  if (when.getTime() > now.getTime() + MAX_DELAY_MS) return "Programmation limitée à 90 jours.";
  return null;
}

/** Les trois alertes que l'API permet de couper pour toute la plateforme. */
export const SWITCHABLE_ALERTS: readonly {
  key: keyof Pick<AlertSettings, "due_soon" | "overdue" | "high_consumption">;
  label: string;
  when: string;
}[] = [
  { key: "due_soon", label: "Échéance proche", when: "5 jours avant, puis le jour même" },
  {
    key: "overdue",
    label: "Facture en retard",
    when: "Le lendemain de l’échéance, puis tous les 7 jours",
  },
  {
    key: "high_consumption",
    label: "Consommation inhabituelle",
    when: "Un jour au-dessus de la moyenne de 30 %",
  },
];

/** Les alertes de la maquette que l'API envoie toujours (aucun interrupteur). */
export const ALWAYS_SENT: readonly { label: string; when: string }[] = [
  { label: "Nouvelle facture", when: "Le jour de son émission" },
  { label: "Paiement réussi ou échoué", when: "Dès la réponse de l’opérateur" },
  { label: "Invitation de payeur délégué", when: "À l’envoi et à l’acceptation" },
];
