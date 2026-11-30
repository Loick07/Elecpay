// Libellés du tableau de bord (maquette A1, `GET /admin/stats`, mois en cours seulement : DA9.1).
// Montants en FCFA entiers (module des formats). Chaque point « À surveiller » ouvre l'écran concerné.
import type { components } from "@/lib/api/schema";
import {
  calendarDate,
  formatDayMonth,
  formatDecimal,
  formatFcfa,
  formatPercent,
  minusSign,
} from "@/lib/format";

type WatchItem = components["schemas"]["WatchItem"];
type Daily = components["schemas"]["DailyCollection"];

export const dashboardKeys = { stats: ["admin", "stats"] as const };

/** L'écran qu'ouvre un point « À surveiller », et le mot du lien (maquette A1). */
export function watchTarget(item: Pick<WatchItem, "kind" | "entity_type" | "entity_id">): {
  href: string;
  action: string;
} {
  const id = item.entity_id;
  switch (item.kind) {
    case "stuck_payment":
      return {
        href: id ? `/transactions/${id}` : "/transactions?status=en_attente",
        action: "Vérifier",
      };
    case "repeated_failures":
      return {
        href: id ? `/utilisateurs/${id}` : "/transactions?status=echouee",
        action: "Voir le client",
      };
    case "reading_anomalies":
      return {
        href: id ? `/compteurs?compteur=${id}` : "/compteurs?today=anomaly",
        action: "Examiner",
      };
    case "long_overdue":
      return { href: "/factures?status=overdue", action: "Lister" };
    case "unissued_bills":
      return { href: id ? `/compteurs?compteur=${id}` : "/compteurs", action: "Examiner" };
    case "failed_emails":
      return { href: id ? `/utilisateurs/${id}` : "/utilisateurs", action: "Voir le client" };
    default:
      return { href: "/journal", action: "Voir" };
  }
}

/** Variation en pourcentage : « +8 % », « −3 % » (signe moins typographique). */
export function changeText(percent: number): string {
  const rounded = Math.round(percent);
  const sign = rounded > 0 ? "+" : rounded < 0 ? minusSign : "";
  return `${sign}${formatPercent(Math.abs(rounded))}`;
}

/** Variation en points : « −0,4 point », « +1,5 points ». */
export function pointsText(points: number): string {
  const rounded = Math.round(points * 10) / 10;
  const sign = rounded > 0 ? "+" : rounded < 0 ? minusSign : "";
  const value = formatDecimal(Math.abs(rounded), 1);
  return `${sign}${value} point${Math.abs(rounded) >= 2 ? "s" : ""}`;
}

/** Résumé en texte du graphique des 30 jours (lu par les lecteurs d'écran). */
export function collectionsSummary(
  days: readonly Daily[],
  total: number,
  payments: number,
): string {
  const best = days.reduce<Daily | null>(
    (top, day) => (!top || day.amount > top.amount ? day : top),
    null,
  );
  const base = `Encaissements des 30 derniers jours : ${formatFcfa(total)}, ${formatDecimal(payments, 0)} paiement${payments > 1 ? "s" : ""}`;
  if (!best || best.amount === 0) return `${base}.`;
  return `${base} ; meilleur jour : ${formatDayMonth(calendarDate(best.day))} (${formatFcfa(best.amount)}).`;
}
