// Libellés de l'écran Paramètres et rôles (maquette A11) : équipe, permissions, tarifs, intégrations.
// Montants en FCFA entiers, prix du kWh en millièmes de FCFA, taux en points de base : les saisies
// sont converties en ENTIERS sans passer par un nombre à virgule (jamais d'arrondi caché).
import type { components } from "@/lib/api/schema";

type TeamMember = components["schemas"]["TeamMember"];
type Tariff = components["schemas"]["TariffRow"];
type IntegrationMode = components["schemas"]["IntegrationMode"];

export const settingsKeys = {
  team: ["admin", "team"] as const,
  tariffs: ["admin", "tariffs"] as const,
  integrations: ["admin", "integrations"] as const,
};

export type TabKey = "equipe" | "permissions" | "tarifs" | "integrations";

export const TABS: readonly { key: TabKey; label: string; level: "staff" | "admin" }[] = [
  { key: "equipe", label: "Équipe", level: "admin" },
  { key: "permissions", label: "Permissions", level: "staff" },
  { key: "tarifs", label: "Tarifs", level: "staff" },
  { key: "integrations", label: "Intégrations", level: "admin" },
];

export const TEAM_ROLES = [
  { value: "support", label: "Support" },
  { value: "admin", label: "Admin" },
  { value: "super_admin", label: "Super admin" },
] as const;

/** État de la double authentification d'un membre (colonne de la maquette A11). */
export function twoFactorText(member: Pick<TeamMember, "two_factor" | "role">): {
  text: string;
  tone: "success" | "warning" | "muted";
} {
  if (member.two_factor === "enabled") return { text: "Activée", tone: "success" };
  if (member.two_factor === "pending") return { text: "En cours d’activation", tone: "warning" };
  return member.role === "support"
    ? { text: "Facultative · non activée", tone: "muted" }
    : { text: "À activer à la prochaine connexion", tone: "warning" };
}

/**
 * Nombre décimal saisi (« 49,08 », « 49.08 », « 18 ») → entier en 1/10^`decimals` (49 080 pour 3
 * décimales), par manipulation du TEXTE ; `null` si la saisie n'est pas un nombre positif ou a trop
 * de décimales.
 */
export function parseScaled(raw: string, decimals: number): number | null {
  const text = raw.replace(/\s/g, "").replace(",", ".");
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return null;
  const fraction = match[2] ?? "";
  if (fraction.length > decimals) return null;
  return Number(match[1]) * 10 ** decimals + Number(fraction.padEnd(decimals, "0") || "0");
}

/** Entier → texte de saisie (« 49080 » en millièmes → « 49,08 »). */
export function scaledText(value: number, decimals: number): string {
  const unit = 10 ** decimals;
  const whole = Math.floor(value / unit);
  const fraction = String(value % unit)
    .padStart(decimals, "0")
    .replace(/0+$/, "");
  return fraction ? `${whole},${fraction}` : String(whole);
}

/** Statut d'une version de tarif aujourd'hui (heure de Brazzaville, `today` au format API). */
export function tariffState(
  tariff: Pick<Tariff, "in_force" | "valid_from">,
  today: string,
): "in_force" | "upcoming" | "closed" {
  if (tariff.in_force) return "in_force";
  return tariff.valid_from > today ? "upcoming" : "closed";
}

export const INTEGRATION_MODES: Record<IntegrationMode, string> = {
  simulated: "Simulateur",
  live: "Branché",
  phase_2: "Phase 2",
};
