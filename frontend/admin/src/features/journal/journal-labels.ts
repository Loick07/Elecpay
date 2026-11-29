// Libellés du journal d'activité (maquette A10). Le journal est en LECTURE SEULE : aucune route ne le
// modifie ni ne le supprime (et la base l'interdit) ; l'écran n'a donc aucune action.
import type { components } from "@/lib/api/schema";
import { ROLE_LABELS } from "@/lib/session/session-context";

type Entry = components["schemas"]["JournalEntry"];
type ActorKind = components["schemas"]["ActorKind"];

export const journalKeys = {
  all: ["admin", "journal"] as const,
  list: (params: Record<string, string | number>) => ["admin", "journal", "list", params] as const,
  domains: ["admin", "journal", "domains"] as const,
};

export const ACTOR_FILTERS: readonly { value: "" | ActorKind; label: string }[] = [
  { value: "", label: "Tous les auteurs" },
  { value: "team", label: "Équipe" },
  { value: "client", label: "Clients" },
  { value: "system", label: "Système et opérateurs" },
];

/** Auteur d'une ligne : « Christelle Mabiala (Admin) », ou « Système » (tâche, opérateur). */
export function actorText(entry: Pick<Entry, "actor">): { name: string; role: string | null } {
  if (!entry.actor) return { name: "Système", role: null };
  return {
    name: entry.actor.full_name,
    role: ROLE_LABELS[entry.actor.role] ?? entry.actor.role,
  };
}

/** Clés les plus courantes des états avant / après, en français ; les autres restent telles quelles. */
const KEY_LABELS: Record<string, string> = {
  status: "statut",
  reason: "motif",
  note: "note",
  reference: "référence",
  role: "rôle",
  amount: "montant",
  title: "titre",
  audience: "destinataires",
  outcome: "résultat",
  origin: "origine",
  file: "fichier",
  is_active: "actif",
  sessions_closed: "sessions fermées",
  household_id: "foyer",
  scheduled_at: "programmée pour",
  due_soon: "échéance proche",
  overdue: "facture en retard",
  high_consumption: "consommation inhabituelle",
};

/** État avant ou après, une ligne par clé (« statut : annulee ») ; `null` si rien. */
export function stateLines(state: Entry["before"]): string[] | null {
  if (!state || Object.keys(state).length === 0) return null;
  return Object.entries(state).map(([key, value]) => {
    const text =
      value === null || value === undefined
        ? "—"
        : typeof value === "string"
          ? value
          : typeof value === "boolean"
            ? value
              ? "oui"
              : "non"
            : JSON.stringify(value);
    return `${KEY_LABELS[key] ?? key} : ${text}`;
  });
}

/** Ce sur quoi porte l'action, avec un lien vers son écran quand il existe. */
export function entityLink(
  entry: Pick<Entry, "entity_type" | "entity_id">,
): { text: string; href: string | null } | null {
  if (entry.entity_id === null) return null;
  const id = entry.entity_id;
  switch (entry.entity_type) {
    case "bill":
      return { text: `facture n° ${id}`, href: `/factures/${id}` };
    case "payment_transaction":
      return { text: `transaction n° ${id}`, href: `/transactions/${id}` };
    case "user":
      return { text: `compte n° ${id}`, href: `/utilisateurs/${id}` };
    case "meter":
      return { text: `compteur n° ${id}`, href: null };
    case "announcement":
      return { text: `annonce n° ${id}`, href: null };
    case "tariff":
      return { text: `tarif n° ${id}`, href: null };
    case "alert_settings":
      return { text: "alertes automatiques", href: null };
    default:
      return { text: `${entry.entity_type} n° ${id}`, href: null };
  }
}
