// Libellés des écrans Factures (maquettes A5 et A6). Montants en FCFA entiers et prix en millièmes
// (champs `*_milli` du contrat) : rien n'est recalculé ici, tout vient de l'API.
import type { components } from "@/lib/api/schema";
import { formatDecimal, formatKwh, formatMonthYear, formatPercent } from "@/lib/format";

type Line = components["schemas"]["BillLinePublic"];
type Filter = components["schemas"]["AdminBillFilter"];

export const billsKeys = {
  all: ["admin", "bills"] as const,
  list: (params: Record<string, string | number>) => ["admin", "bills", "list", params] as const,
  detail: (id: number) => ["admin", "bills", "detail", id] as const,
};

/** Pastilles de la maquette A5, plus « Paiement en cours » (filtre du contrat). */
export const BILL_FILTERS: readonly { value: "" | Filter; label: string }[] = [
  { value: "", label: "Toutes" },
  { value: "unpaid", label: "À payer" },
  { value: "pending_payment", label: "Paiement en cours" },
  { value: "overdue", label: "En retard" },
  { value: "paid", label: "Payées" },
  { value: "cancelled", label: "Annulées" },
];

/** Mois d'émission proposés : les 12 derniers (heure de Brazzaville), du plus récent au plus ancien. */
export function recentMonths(now: Date, count = 12): { value: string; label: string }[] {
  const local = new Date(now.getTime() + 60 * 60 * 1000); // UTC+1, sans heure d'été
  let year = local.getUTCFullYear();
  let month = local.getUTCMonth() + 1;
  const months: { value: string; label: string }[] = [];
  for (let i = 0; i < count; i += 1) {
    months.push({
      value: `${year}-${String(month).padStart(2, "0")}`,
      label: formatMonthYear(year, month),
    });
    month -= 1;
    if (month === 0) {
      month = 12;
      year -= 1;
    }
  }
  return months;
}

/** Libellé d'un mois « 2026-11 » → « novembre 2026 ». */
export function monthLabel(value: string): string {
  const [year, month] = value.split("-").map(Number);
  return year && month ? formatMonthYear(year, month) : value;
}

/**
 * Détail d'une ligne, LE MÊME que l'application (`frontend/mobile/lib/features/bills/bills_rules.dart`,
 * `billLineDetail`) : « 417,4 kWh × 49,08 FCFA », « 2 mois × 2 550 FCFA », « 18 % du hors taxes »,
 * « 5 % de la TVA », « Montant fixe, sans TVA ».
 */
export function lineDetail(line: Line): string | null {
  const quantity = line.quantity_milli !== null ? line.quantity_milli / 1000 : null;
  const price = line.unit_price_milli !== null ? line.unit_price_milli / 1000 : null;
  const rate = line.rate_bp !== null ? line.rate_bp / 100 : null;
  switch (line.kind) {
    case "energy":
    case "fixed_fee": {
      if (quantity === null || price === null) return null;
      const amount =
        line.unit === "kWh"
          ? formatKwh(quantity)
          : `${formatDecimal(quantity, 3)}${line.unit ? ` ${line.unit}` : ""}`;
      return `${amount} × ${formatDecimal(price)} FCFA`;
    }
    case "vat":
      return rate !== null ? `${formatPercent(rate)} du hors taxes` : null;
    case "additional_tax":
      return rate !== null ? `${formatPercent(rate)} de la TVA` : null;
    case "audiovisual_fee":
      return "Montant fixe, sans TVA";
    default:
      return null;
  }
}

/** Indice de la dernière ligne hors taxes (consommation, droit fixe) : « Total hors taxes » après. */
export function subtotalAfter(lines: readonly Line[]): number | null {
  let last: number | null = null;
  lines.forEach((line, index) => {
    if (line.kind === "energy" || line.kind === "fixed_fee") last = index;
  });
  return last;
}
