// Factures (A4), avec les sessions enregistrées par 01-connexion.
import { capture } from "./support/capture";
import { expect, expectAccessible, test } from "./support/test";

test.describe("support", () => {
  test.use({ session: "support" });

  test("factures : fiche consultable, aucune action, PDF inscrit au journal", async ({ page }) => {
    // Factures (A4) vues par le support : fiche consultable, aucune action, aucun champ de saisie.
    await page.goto("/factures");
    await page.getByRole("table", { name: "Factures" }).getByRole("link").first().click();
    await expect(page.getByRole("region", { name: "Lignes de la facture" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Annuler la facture|Réémettre/ })).toHaveCount(0);
    await expect(page.locator("main input, main textarea, main select")).toHaveCount(0);
    // PDF (DA4.1) : le support le télécharge aussi ; le téléchargement est inscrit au journal.
    const supportPdf = page.waitForEvent("download");
    await page.getByRole("button", { name: "Télécharger le PDF" }).click();
    expect((await supportPdf).suggestedFilename()).toMatch(/\.pdf$/);
    await expect(page.getByText(/téléchargé le PDF d'une facture/).first()).toBeVisible();
  });
});

test.describe("admin", () => {
  test.use({ session: "admin" });

  test("factures : annulation avec motif, réémission, PDF, facture payée non annulable", async ({
    page,
  }) => {
    await page.goto("/");
    // Factures (A4) : totaux du mois, filtre, fiche ; annulation (motif de moins de 10 caractères
    // refusé), réémission vers la nouvelle facture ; les deux actions dans l'historique ; une
    // facture payée ne s'annule pas.
    await page
      .getByRole("navigation", { name: "Menu principal" })
      .getByRole("link", { name: "Factures" })
      .click();
    await expect(page.getByRole("region", { name: /^Factures émises en / })).toBeVisible();
    const bills = page.getByRole("table", { name: "Factures" });
    // Données de démo : les factures non payées sont déjà en retard (retard calculé à la lecture).
    await page.getByRole("button", { name: "En retard", exact: true }).click();
    await expect(page).toHaveURL(/\/factures\?status=overdue$/);
    await expect(bills.getByRole("link").first()).toBeVisible();
    await expectAccessible(page);
    await capture(page, "factures");
    await bills.getByRole("link").first().click();
    await expect(page).toHaveURL(/\/factures\/\d+$/);
    const cancelledUrl = page.url();
    await expect(page.getByRole("region", { name: "Lignes de la facture" })).toBeVisible();
    await expect(page.locator("main input, main textarea, main select")).toHaveCount(0);
    await expectAccessible(page);
    await capture(page, "facture-detail");
    const adminPdf = page.waitForEvent("download");
    await page.getByRole("button", { name: "Télécharger le PDF" }).click();
    expect((await adminPdf).suggestedFilename()).toMatch(/\.pdf$/);
    await expect(
      page
        .getByRole("region", { name: "Historique" })
        .getByText("Administrateur Démo a téléchargé le PDF d'une facture"),
    ).toBeVisible();

    await page.getByRole("button", { name: "Annuler la facture" }).click();
    const cancel = page.getByRole("alertdialog");
    await cancel.getByLabel("Motif de l’annulation (obligatoire)").fill("Erreur");
    await cancel.getByRole("button", { name: "Annuler la facture" }).click();
    await expect(cancel.getByText("Motif trop court : 10 caractères minimum.")).toBeVisible();
    await capture(page, "annulation-facture", "screen");
    await cancel
      .getByLabel("Motif de l’annulation (obligatoire)")
      .fill("Index de fin de période erroné");
    await cancel.getByRole("button", { name: "Annuler la facture" }).click();
    await expect(page.getByText("Facture annulée.")).toBeVisible();
    await expect(page.getByText(/motif : « Index de fin de période erroné »/)).toBeVisible();
    const history = page.getByRole("region", { name: "Historique" });
    await expect(history.getByText("Administrateur Démo a annulé une facture")).toBeVisible();
    await expect(page.getByRole("button", { name: "Annuler la facture" })).toHaveCount(0);

    await page.getByRole("button", { name: "Réémettre la facture" }).click();
    const reissue = page.getByRole("alertdialog");
    await reissue
      .getByLabel("Motif de la réémission (obligatoire)")
      .fill("Réémission après correction de l’index");
    await reissue.getByRole("button", { name: "Réémettre" }).click();
    await expect(page.getByText(/^Facture réémise : N° \d+\./)).toBeVisible();
    await expect(page).not.toHaveURL(cancelledUrl);
    await expect(page.getByText(/Cette facture remplace la facture annulée/)).toBeVisible();
    await expect(
      page
        .getByRole("region", { name: "Historique" })
        .getByText("Administrateur Démo a réémis une facture"),
    ).toBeVisible();

    await page.goto("/factures?status=paid");
    await bills.getByRole("link").first().click();
    await expect(page.getByText("Facture payée : elle ne peut plus être annulée.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Annuler la facture" })).toHaveCount(0);
  });
});
