// Libellés des écrans Transactions (maquettes A7 et A8). Montants en FCFA entiers, dates à Brazzaville
// (module des formats). Les statuts viennent UNIQUEMENT des opérateurs : rien ici ne fait passer une
// transaction à « Réussie » ; aucun « Marquer comme payée » n'existe.
import type { components } from "@/lib/api/schema";
import { formatApiDate, formatDayMonth, formatFcfa } from "@/lib/format";
import { transactionStatus } from "@/lib/status/statuses";

type Row = components["schemas"]["AdminTransactionRow"];
type Detail = components["schemas"]["AdminTransactionDetail"];
type Filter = components["schemas"]["TransactionFilter"];
type ProviderState = components["schemas"]["ProviderState"];
type Resolution = components["schemas"]["DisputeResolution"];
type Comparison = Detail["comparison"][number];

export const transactionsKeys = {
  all: ["admin", "transactions"] as const,
  list: (params: Record<string, string | number>) =>
    ["admin", "transactions", "list", params] as const,
  detail: (id: number) => ["admin", "transactions", "detail", id] as const,
};

/** Pastilles de la maquette A7, plus les deux listes de travail du contrat. */
export const TRANSACTION_FILTERS: readonly { value: "" | Filter; label: string }[] = [
  { value: "", label: "Toutes" },
  { value: "en_attente", label: "En attente" },
  { value: "reussie", label: "Réussies" },
  { value: "echouee", label: "Échouées" },
  { value: "expiree", label: "Expirées" },
  { value: "to_reconcile", label: "À rapprocher" },
  { value: "open_dispute", label: "Litiges ouverts" },
];

export const OPERATOR_FILTERS: readonly { value: "" | "mtn" | "airtel"; label: string }[] = [
  { value: "", label: "Tous les opérateurs" },
  { value: "mtn", label: "MTN MoMo" },
  { value: "airtel", label: "Airtel Money" },
];

const DAY_MS = 24 * 60 * 60 * 1000;
const BRAZZAVILLE_OFFSET_MS = 60 * 60 * 1000; // UTC+1, sans heure d'été

/**
 * Jours proposés (heure de Brazzaville), du plus récent au plus ancien : « Aujourd’hui · 29 nov. »,
 * « Hier · 28 nov. », puis « 27 nov. »… Valeur au format de l'API (« 2026-11-29 »).
 */
export function recentDays(now: Date, count = 14): { value: string; label: string }[] {
  const local = new Date(now.getTime() + BRAZZAVILLE_OFFSET_MS);
  const days: { value: string; label: string }[] = [];
  for (let i = 0; i < count; i += 1) {
    const day = new Date(
      Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - i * DAY_MS,
    );
    const date = {
      year: day.getUTCFullYear(),
      month: day.getUTCMonth() + 1,
      day: day.getUTCDate(),
    };
    const short = formatDayMonth(date);
    days.push({
      value: formatApiDate(date),
      label: i === 0 ? `Aujourd’hui · ${short}` : i === 1 ? `Hier · ${short}` : short,
    });
  }
  return days;
}

/** Durée lisible : « 38 s », « 1 min 12 s », « 14 min », « 2 h 05 ». */
export function durationText(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return `${total} s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) {
    const rest = total % 60;
    return minutes < 10 && rest > 0 ? `${minutes} min ${rest} s` : `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${String(minutes % 60).padStart(2, "0")}`;
}

function elapsedSeconds(from: string, to: Date | string): number {
  return (new Date(to).getTime() - new Date(from).getTime()) / 1000;
}

/** Durée d'attente d'une transaction en attente : « depuis 14 min », « depuis moins d’une minute ». */
export function waitingText(initiatedAt: string, now: Date): string {
  const seconds = elapsedSeconds(initiatedAt, now);
  return seconds < 60 ? "depuis moins d’une minute" : `depuis ${durationText(seconds)}`;
}

/**
 * Ligne sous le statut (maquette A7) : « PIN saisi, débit non confirmé · depuis 14 min »,
 * « confirmée en 41 s », ou le motif d'échec donné par l'opérateur.
 */
export function statusNote(
  row: Pick<Row, "status" | "pin_entered" | "initiated_at" | "confirmed_at" | "failure_reason">,
  now: Date,
): string | null {
  switch (row.status) {
    case "en_attente":
      return `${row.pin_entered ? "PIN saisi, débit non confirmé" : "Code PIN pas encore saisi"} · ${waitingText(row.initiated_at, now)}`;
    case "reussie":
      return row.confirmed_at
        ? `confirmée en ${durationText(elapsedSeconds(row.initiated_at, row.confirmed_at))}`
        : null;
    default:
      return row.failure_reason;
  }
}

/** Ce que l'opérateur a répondu (`ProviderState`), en clair. */
export const PROVIDER_STATE_LABELS: Record<ProviderState, string> = {
  pending: "En attente du code PIN",
  pin_entered: "PIN saisi, débit non confirmé",
  succeeded: "Débit confirmé",
  failed: "Débit refusé",
};

/** Résultat d'une relance (`RecheckResult.outcome`), pour la chronologie. */
export const OUTCOME_TEXT: Record<string, string> = {
  unchanged: "réponse : rien de nouveau",
  pin_entered: "réponse : code PIN saisi, débit en cours",
  succeeded: "réponse : débit confirmé",
  failed: "réponse : débit refusé",
  expired: "délai dépassé sans code PIN",
  amount_mismatch: "réponse : montant différent (à rapprocher)",
  conflict: "réponse contradictoire (à rapprocher)",
};

/** D'où vient une réponse de l'opérateur (`origin` des traces du paiement). */
export const ORIGIN_TEXT: Record<string, string> = {
  webhook: "notification de l’opérateur",
  status_check: "suivi du paiement dans l’application",
  admin_recheck: "vérification relancée par l’équipe",
};

/** Détail d'un événement de la chronologie : codes traduits, textes de l'API gardés tels quels. */
export function timelineDetail(detail: string | null): string | null {
  if (detail === null) return null;
  return OUTCOME_TEXT[detail] ?? ORIGIN_TEXT[detail] ?? detail;
}

/** Ton de l'avis après une relance : réussite, refus, anomalie ou rien de nouveau. */
export function recheckTone(outcome: string): "success" | "warning" | "info" {
  if (outcome === "succeeded") return "success";
  if (["failed", "expired", "amount_mismatch", "conflict"].includes(outcome)) return "warning";
  return "info";
}

export const RESOLUTION_LABELS: Record<Resolution, string> = {
  no_debit: "Aucun débit chez l’opérateur",
  refunded: "Client remboursé par l’opérateur",
  debit_confirmed: "Débit confirmé par l’opérateur",
};

/** Valeur d'une ligne du rapprochement, côté ElecPay ou côté opérateur. */
export function comparisonValue(
  line: Pick<Comparison, "field">,
  value: string | null,
  side: "elecpay" | "operator",
): string | null {
  if (value === null) return null;
  if (line.field === "amount") {
    const amount = Number(value);
    return Number.isInteger(amount) ? formatFcfa(amount) : value;
  }
  if (line.field === "status") {
    return side === "elecpay"
      ? transactionStatus(value).label
      : (PROVIDER_STATE_LABELS[value as ProviderState] ?? value);
  }
  return value;
}

/** Concordance d'une ligne : « Identique », « Liée », « Rapprochée », « Différent », « Non indiqué ». */
export function concordance(
  line: Pick<Comparison, "field" | "matches">,
  checked: boolean,
): { text: string; tone: "success" | "error" | "muted" } {
  if (!checked) return { text: "Jamais vérifiée", tone: "muted" };
  if (line.matches === null) return { text: "Non indiqué", tone: "muted" };
  if (!line.matches) {
    return { text: line.field === "status" ? "À vérifier" : "Différent", tone: "error" };
  }
  const text =
    line.field === "provider_ref" ? "Liée" : line.field === "status" ? "Rapprochée" : "Identique";
  return { text, tone: "success" };
}

/** Relecture du détail (DA2.3) : toutes les 10 s tant que la transaction est en attente, sinon jamais. */
export const PENDING_REFRESH_MS = 10_000;

export function detailRefetchInterval(detail: Pick<Detail, "status"> | undefined): number | false {
  return detail?.status === "en_attente" ? PENDING_REFRESH_MS : false;
}
