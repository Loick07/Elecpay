// @vitest-environment node
import { describe, expect, it } from "vitest";

import { formatFcfa } from "@/lib/format";

import { accountActions } from "./user-actions";
import { deviceText, roleText, searchHint, unpaidText, userReference } from "./user-labels";

const unpaid = (overrides: Partial<Parameters<typeof unpaidText>[0]> = {}) => ({
  count: 0,
  amount: 0,
  overdue_count: 0,
  pending_payment_count: 0,
  oldest_overdue_days: null,
  ...overrides,
});

describe("colonne « Factures impayées » (maquette A2)", () => {
  it.each([
    [unpaid(), "—", "none"],
    [unpaid({ count: 1, amount: 25818 }), `1 · ${formatFcfa(25818)}`, "warning"],
    [
      unpaid({ count: 1, amount: 9000, pending_payment_count: 1 }),
      "1 · paiement en attente",
      "warning",
    ],
    [
      unpaid({ count: 2, amount: 9, overdue_count: 1, oldest_overdue_days: 12 }),
      "2 · dont 1 en retard",
      "error",
    ],
    [
      unpaid({ count: 1, amount: 9, overdue_count: 1, oldest_overdue_days: 55 }),
      "1 · en retard de 55 j",
      "error",
    ],
  ])("%j → %s", (value, text, tone) => {
    expect(unpaidText(value)).toEqual({ text, tone });
  });
});

it("rôle : payeur délégué ajouté au rôle du compte", () => {
  expect(roleText({ role: "client", is_delegated_payer: true })).toBe("Client · payeur délégué");
  expect(roleText({ role: "super_admin", is_delegated_payer: false })).toBe("Super admin");
});

it("référence d’affichage et appareil d’une session", () => {
  expect(userReference(184)).toBe("USR-000184");
  expect(deviceText("Mozilla/5.0 (Linux; Android 14) Chrome/130.0")).toBe("Android · Chrome");
  expect(deviceText("Mozilla/5.0 (Windows NT 10.0) Chrome/130 Edg/130")).toBe("Windows · Edge");
  expect(deviceText("Dart/3.9 (dart:io)")).toBe("Application ElecPay");
  expect(deviceText(null)).toBe("Appareil inconnu");
});

it("recherche par numéro : au moins 3 chiffres ; un nom passe toujours", () => {
  expect(searchHint("06")).toBe("Saisissez au moins 3 chiffres pour chercher un numéro.");
  expect(searchHint("+242 0")).toBeNull(); // 4 chiffres
  expect(searchHint("061")).toBeNull();
  expect(searchHint("Ng")).toBeNull();
  expect(searchHint("")).toBeNull();
});

describe("actions proposées (le serveur décide de toute façon)", () => {
  const me = { id: 2 };
  it("support : aucune action, aucun message", () => {
    expect(
      accountActions({ id: 9, role: "client" }, me, { canToggle: false, superAdmin: false }),
    ).toEqual({ allowed: false, note: null });
  });
  it("admin : un client oui ; son propre compte et l’équipe non, avec la raison", () => {
    const admin = { canToggle: true, superAdmin: false };
    expect(accountActions({ id: 9, role: "client" }, me, admin).allowed).toBe(true);
    expect(accountActions({ id: 2, role: "admin" }, me, admin).note).toBe(
      "Votre propre compte : rendez-vous dans Mon compte.",
    );
    expect(accountActions({ id: 3, role: "support" }, me, admin).note).toBe(
      "Seul un super admin agit sur un compte de l’équipe.",
    );
  });
  it("super admin : l’équipe aussi, jamais lui-même", () => {
    const superAdmin = { canToggle: true, superAdmin: true };
    expect(accountActions({ id: 3, role: "support" }, { id: 1 }, superAdmin).allowed).toBe(true);
    expect(accountActions({ id: 1, role: "super_admin" }, { id: 1 }, superAdmin).allowed).toBe(
      false,
    );
  });
});
