// Libellés des écrans Utilisateurs (maquettes A2 et A3), écrits une seule fois pour la liste et le
// détail. Montants par le module des formats (FCFA entiers, espaces insécables).
import type { components } from "@/lib/api/schema";
import { formatFcfa } from "@/lib/format";
import { ROLE_LABELS } from "@/lib/session/session-context";

type UserRow = components["schemas"]["AdminUserRow"];
type Unpaid = components["schemas"]["UnpaidSummary"];
type Operator = components["schemas"]["MobileOperator"];
type HouseholdRole = components["schemas"]["HouseholdRole"];

/** Clés des lectures (une relecture de `usersKeys.all` rafraîchit liste ET détail). */
export const usersKeys = {
  all: ["admin", "users"] as const,
  list: (params: Record<string, string | number>) => ["admin", "users", "list", params] as const,
  detail: (id: number) => ["admin", "users", "detail", id] as const,
};

const TEAM_ROLES = new Set(["support", "admin", "super_admin"]);

export function isTeamRole(role: string): boolean {
  return TEAM_ROLES.has(role);
}

/** « Client », « Client · payeur délégué », « Support »… */
export function roleText(user: Pick<UserRow, "role" | "is_delegated_payer">): string {
  const role = ROLE_LABELS[user.role] ?? user.role;
  return user.is_delegated_payer ? `${role} · payeur délégué` : role;
}

export type UnpaidTone = "none" | "warning" | "error";

/** Colonne « Factures impayées » de la maquette A2 (« 2 · dont 1 en retard »…). */
export function unpaidText(unpaid: Unpaid): { text: string; tone: UnpaidTone } {
  if (unpaid.count === 0) return { text: "—", tone: "none" };
  if (unpaid.overdue_count > 0) {
    if (unpaid.count === 1 && unpaid.oldest_overdue_days !== null) {
      return { text: `1 · en retard de ${unpaid.oldest_overdue_days} j`, tone: "error" };
    }
    return { text: `${unpaid.count} · dont ${unpaid.overdue_count} en retard`, tone: "error" };
  }
  if (unpaid.pending_payment_count > 0) {
    return { text: `${unpaid.count} · paiement en attente`, tone: "warning" };
  }
  return { text: `${unpaid.count} · ${formatFcfa(unpaid.amount)}`, tone: "warning" };
}

/** Opérateurs écrits en toutes lettres (charte : pas de logos dessinés). */
export const OPERATOR_LABELS: Record<Operator, string> = {
  mtn: "MTN MoMo",
  airtel: "Airtel Money",
};

export const HOUSEHOLD_ROLE_LABELS: Record<HouseholdRole, string> = {
  owner: "Propriétaire",
  payer: "Payeur délégué",
  viewer: "Lecture seule",
};

/** Référence d'affichage d'un compte (maquette A3 : « ID USR-000184 »). */
export function userReference(id: number): string {
  return `USR-${String(id).padStart(6, "0")}`;
}

/** Appareil lisible à partir du navigateur enregistré avec la session (« Android », « Windows »…). */
export function deviceText(userAgent: string | null): string {
  if (!userAgent) return "Appareil inconnu";
  const rules: [RegExp, string][] = [
    [/android/i, "Android"],
    [/iphone|ipad/i, "iPhone"],
    [/windows/i, "Windows"],
    [/mac os|macintosh/i, "Mac"],
    [/linux/i, "Linux"],
    [/dart|okhttp/i, "Application ElecPay"],
  ];
  const system = rules.find(([pattern]) => pattern.test(userAgent))?.[1] ?? "Appareil inconnu";
  const browser = /edg\//i.test(userAgent)
    ? "Edge"
    : /chrome\//i.test(userAgent)
      ? "Chrome"
      : /firefox\//i.test(userAgent)
        ? "Firefox"
        : /safari\//i.test(userAgent)
          ? "Safari"
          : null;
  return browser ? `${system} · ${browser}` : system;
}

/** Recherche par numéro : au moins 3 chiffres (règle du backend) ; sinon `null` (rien envoyé). */
export function searchHint(query: string): string | null {
  const trimmed = query.trim();
  if (!trimmed || /\p{L}/u.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "").length;
  return digits < 3 ? "Saisissez au moins 3 chiffres pour chercher un numéro." : null;
}
