// Libellés de l'écran Compteurs (maquette A4). Énergies en Wh entiers dans l'API : l'affichage en kWh
// passe par le module des formats. Un relevé n'est JAMAIS modifié : une anomalie se traite par un
// relevé de contrôle ou se classe sans suite.
import { Check, CircleDashed, PauseCircle, TrendingDown } from "lucide-react";

import type { components } from "@/lib/api/schema";
import { formatDecimal, formatIndexValue } from "@/lib/format";
import type { StatusStyle } from "@/lib/status/statuses";

type TodayStatus = components["schemas"]["TodayStatus"];
type AnomalyStatus = components["schemas"]["AnomalyStatus"];

export const metersKeys = {
  all: ["admin", "meters"] as const,
  list: (params: Record<string, string | number>) => ["admin", "meters", "list", params] as const,
  detail: (id: number) => ["admin", "meters", "detail", id] as const,
};

/** Pastilles de la maquette A4 ; « Anomalies » y est séparé en index en baisse et relevé manquant. */
export const METER_FILTERS: readonly { value: "" | TodayStatus; label: string }[] = [
  { value: "", label: "Tous" },
  { value: "received", label: "Relevé reçu" },
  { value: "anomaly", label: "Index en baisse" },
  { value: "missing", label: "Relevé manquant" },
  { value: "inactive", label: "Inactifs" },
];

/** État du compteur ce jour-là (badge de la colonne « Relevé du jour »). */
export const TODAY_STATUSES: Record<TodayStatus, StatusStyle> = {
  received: { label: "Reçu", tone: "success", icon: Check },
  anomaly: { label: "Index en baisse", tone: "error", icon: TrendingDown },
  missing: { label: "Manquant", tone: "warning", icon: CircleDashed },
  inactive: { label: "Inactif", tone: "muted", icon: PauseCircle },
};

/** Traitement d'une anomalie (`null` : à traiter). */
export function anomalyStatusText(status: AnomalyStatus | null): string {
  if (status === "control_requested") return "Relevé de contrôle demandé";
  if (status === "dismissed") return "Classée sans suite";
  return "À traiter";
}

/** Index d'un compteur (Wh) : « 18 741,4 kWh ». */
export function indexText(wh: number | null | undefined): string | null {
  return wh === null || wh === undefined ? null : `${formatIndexValue(wh / 1000)} kWh`;
}

/** Puissance souscrite (VA) : « 6 kVA », « 4,4 kVA ». */
export function powerText(va: number | null | undefined): string | null {
  return va ? `${formatDecimal(va / 1000, 1)} kVA` : null;
}

/**
 * « 1 anomalie non traitée », « 4 anomalies non traitées » : TOUT l'historique du compteur (le
 * panneau les date une à une) ; l'indicateur du haut, lui, ne compte que les 30 derniers jours.
 */
export function openAnomaliesText(count: number): string | null {
  if (count <= 0) return null;
  return `${count} ${count > 1 ? "anomalies non traitées" : "anomalie non traitée"}`;
}
