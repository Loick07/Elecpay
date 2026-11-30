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
      // Sans compteur : aucun relevé anormal sur 7 jours, seulement des relevés manquants.
      return {
        href: id ? `/compteurs?compteur=${id}` : "/compteurs?today=missing",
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

/**
 * Texte d'un point « À surveiller ». Pour les relevés, la période est dite : le tableau de bord ne
 * signale que les anomalies des 7 derniers jours, alors que la pastille du menu et l'écran
 * Compteurs comptent celles à traiter sur 30 jours (vu par Loick le 01/12/2026 : « 0 relevé
 * anormal » à côté d'une pastille « 1 »). Sans anomalie sur 7 jours, le point ne parle que des
 * relevés manquants du jour (titre de l'API : « 0 relevé anormal », détail : « 2 relevés manquants »).
 */
export function watchText(item: Pick<WatchItem, "kind" | "title" | "detail">): {
  title: string;
  detail: string;
} {
  if (item.kind !== "reading_anomalies") return { title: item.title, detail: item.detail };
  const count = Number(/^(\d+) relevés? anorma/.exec(item.title)?.[1] ?? Number.NaN);
  if (count === 0) {
    return {
      title: `${item.detail} aujourd’hui`,
      detail: "Aucun relevé anormal ces 7 derniers jours",
    };
  }
  return { title: `${item.title} ces 7 derniers jours`, detail: item.detail };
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
