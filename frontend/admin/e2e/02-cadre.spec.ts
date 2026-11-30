// Cadre et écran d'essai des composants (A2.3), avec les sessions enregistrées par 01-connexion.
import { capture } from "./support/capture";
import { expect, expectAccessible, test } from "./support/test";

test.describe("support", () => {
  test.use({ session: "support" });

  test("essai des composants : numéros masqués, pas d’export (admin)", async ({ page }) => {
    // Écran d'essai (A2.3) vu par le support : numéros masqués par l'API, pas d'export (admin).
    await page.goto("/essai-composants");
    const supportTable = page.getByRole("table", { name: "Utilisateurs" });
    await expect(supportTable.getByRole("button").first()).toBeVisible();
    await expect(supportTable.getByText(/\*\*/).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Exporter (CSV)" })).toHaveCount(0);
  });
});

test.describe("admin", () => {
  test.use({ session: "admin" });

  test("essai des composants : tableau, filtres, panneau, confirmation avec motif, export", async ({
    page,
  }) => {
    // Écran d'essai des composants (A2.3, « Terminé quand ») : tableau, filtres dans l'adresse,
    // panneau, confirmation avec motif, export CSV, sur la vraie API de test.
    await page.goto("/essai-composants");
    const table = page.getByRole("table", { name: "Utilisateurs" });
    await expect(table.getByRole("button").first()).toBeVisible();
    await page.getByRole("button", { name: "Équipe ElecPay" }).click();
    await expect(page).toHaveURL(/\/essai-composants\?kind=team$/);
    await page.getByRole("searchbox", { name: "Rechercher un utilisateur" }).fill("Agent");
    await expect(page).toHaveURL(/\/essai-composants\?kind=team&q=Agent$/);
    const row = table.getByRole("button", { name: /Agent Support Démo/ });
    await expect(row).toBeVisible();
    await expect(table.getByRole("button")).toHaveCount(1);
    await row.click();
    const panel = page.getByRole("region", { name: "Agent Support Démo" });
    await expect(
      panel.getByRole("heading", { level: 2, name: "Agent Support Démo" }),
    ).toBeFocused();
    await expectAccessible(page);
    await capture(page, "essai-composants");

    await panel.getByRole("button", { name: "Essayer la confirmation avec motif" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByLabel("Motif")).toBeFocused();
    await dialog.getByLabel("Motif").fill("Court");
    await dialog.getByRole("button", { name: "Confirmer l’essai" }).click();
    await expect(dialog.getByText("Motif trop court : 10 caractères minimum.")).toBeVisible();
    await expectAccessible(page);
    await capture(page, "confirmation-motif", "screen");
    await dialog.getByLabel("Motif").fill("Essai du motif obligatoire");
    await dialog.getByRole("button", { name: "Confirmer l’essai" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(
      page.getByText(
        "Essai réussi : motif « Essai du motif obligatoire » accepté, aucune action envoyée.",
      ),
    ).toBeVisible();
    // La fenêtre fermée rend le focus au bouton du panneau ; Échap referme alors le panneau et
    // rend le focus à la ligne qui l'avait ouvert.
    await expect(
      panel.getByRole("button", { name: "Essayer la confirmation avec motif" }),
    ).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(row).toBeFocused();

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exporter (CSV)" }).click();
    expect((await download).suggestedFilename()).toMatch(/\.csv$/);
    await expect(page.getByText(/^Export prêt : .+\.csv\.$/)).toBeVisible();
  });
});
