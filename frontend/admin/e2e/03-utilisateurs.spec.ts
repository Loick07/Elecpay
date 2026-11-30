// Utilisateurs (A3), avec les sessions enregistrées par 01-connexion.
import { capture } from "./support/capture";
import { expect, expectAccessible, test } from "./support/test";

test.describe("support", () => {
  test.use({ session: "support" });

  test("utilisateurs : recherche, fiche, numéro masqué, aucune action", async ({ page }) => {
    await page.goto("/");
    // Utilisateurs (A3) vus par le support : recherche, fiche, numéro masqué, AUCUNE action.
    await page
      .getByRole("navigation", { name: "Menu principal" })
      .getByRole("link", { name: "Utilisateurs" })
      .click();
    await expect(page.getByRole("heading", { level: 1, name: "Utilisateurs" })).toBeVisible();
    await page.getByRole("searchbox", { name: "Rechercher un utilisateur" }).fill("Loubaki");
    await expect(page).toHaveURL(/\/utilisateurs\?q=Loubaki$/);
    const supportList = page.getByRole("table", { name: "Utilisateurs" });
    await supportList.getByRole("link", { name: /Patrick Loubaki/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Patrick Loubaki" })).toBeVisible();
    await expect(page.getByText(/\*\*\*.*· inscrit le/)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Désactiver|Réactiver|code de réinitialisation/ }),
    ).toHaveCount(0);
    await expectAccessible(page);
  });
});

test.describe("admin", () => {
  test.use({ session: "admin" });

  test("utilisateurs : désactivation avec motif, réactivation, code, journal du compte", async ({
    page,
  }) => {
    await page.goto("/");
    // Utilisateurs (A3) : liste, fiche d'un client, désactivation avec motif, réactivation, code de
    // réinitialisation ; chaque action au journal du compte.
    await page
      .getByRole("navigation", { name: "Menu principal" })
      .getByRole("link", { name: "Utilisateurs" })
      .click();
    const users = page.getByRole("table", { name: "Utilisateurs" });
    await expect(users.getByRole("link").first()).toBeVisible();
    await expectAccessible(page);
    await capture(page, "utilisateurs");
    await page.getByRole("button", { name: "Clients" }).click();
    await page.getByRole("searchbox", { name: "Rechercher un utilisateur" }).fill("Patrick");
    await expect(page).toHaveURL(/\/utilisateurs\?kind=client&q=Patrick$/);
    await users.getByRole("link", { name: /Patrick Loubaki/ }).click();
    await expect(page).toHaveURL(/\/utilisateurs\/\d+$/);
    await expect(page.getByRole("heading", { level: 1, name: "Patrick Loubaki" })).toBeVisible();
    // Numéro en entier pour un admin (espaces insécables du format : expression régulière).
    await expect(page.getByText(/\+242\s06\s000\s01\s05 · pas d’e-mail/)).toBeVisible();
    await expectAccessible(page);
    await capture(page, "utilisateur-detail");

    await page.getByRole("button", { name: "Désactiver le compte" }).click();
    const deactivate = page.getByRole("alertdialog", {
      name: "Désactiver le compte de Patrick Loubaki ?",
    });
    await deactivate.getByRole("radio", { name: "Demande du titulaire" }).check();
    await expectAccessible(page);
    await capture(page, "desactivation", "screen");
    await deactivate.getByRole("button", { name: "Désactiver" }).click();
    await expect(page.getByText(/^Compte désactivé\. \d+ sessions? fermées?\.$/)).toBeVisible();
    await expect(page.getByText(/· motif : Demande du titulaire/)).toBeVisible();
    const journal = page.getByRole("region", { name: "Journal du compte" });
    await expect(journal.getByText(/désactiv/i).first()).toBeVisible();

    await page.getByRole("button", { name: "Réactiver le compte" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Réactiver le compte" })
      .click();
    await expect(page.getByText("Compte réactivé.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Désactiver le compte" })).toBeVisible();
    await expect(journal.getByText(/réactiv/i).first()).toBeVisible();

    await page.getByRole("button", { name: "Envoyer un code de réinitialisation" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Envoyer le code" }).click();
    await expect(page.getByText(/^Code envoyé par SMS au /)).toBeVisible();
    await expect(journal.getByText(/code de réinitialisation/i).first()).toBeVisible();

    // Un compte de l'équipe : seul un super admin agit dessus.
    await page.getByRole("link", { name: "Utilisateurs" }).first().click();
    await page.getByRole("button", { name: "Équipe ElecPay" }).click();
    await page.getByRole("searchbox", { name: "Rechercher un utilisateur" }).fill("Agent");
    await expect(page).toHaveURL(/\/utilisateurs\?kind=team&q=Agent$/);
    await users.getByRole("link", { name: /Agent Support Démo/ }).click();
    await expect(
      page.getByText("Seul un super admin agit sur un compte de l’équipe."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Désactiver le compte" })).toHaveCount(0);
  });
});
