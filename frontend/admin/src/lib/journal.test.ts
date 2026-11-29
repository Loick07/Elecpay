// @vitest-environment node
import { expect, it } from "vitest";

import { eventText } from "./journal";

it("auteur pour sujet ; sans auteur, le libellé avec une majuscule", () => {
  expect(eventText("a annulé une facture", "Admin Démo")).toBe("Admin Démo a annulé une facture");
  expect(eventText("Facture émise", null)).toBe("Facture émise");
  expect(eventText("compte créé depuis l'application", null)).toBe(
    "Compte créé depuis l'application",
  );
  expect(eventText("Facture émise", "Admin Démo")).toBe("Facture émise · par Admin Démo");
});
