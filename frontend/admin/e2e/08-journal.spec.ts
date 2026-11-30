// Journal d'activité (A8.4, test transversal) avec la session admin enregistrée par 01-connexion :
// chaque action sensible des parcours 03 à 07 y est inscrite, avec son auteur. Puis le nom de
// l'admin (Mon compte).
import { capture } from "./support/capture";
import { expectJournal } from "./support/journal";
import { expect, expectAccessible, test } from "./support/test";

test.describe("admin", () => {
  test.use({ session: "admin" });

  test("journal : les actions sensibles d’A3 à A7 avec leur auteur ; puis le nom de l’admin", async ({
    page,
  }) => {
    await page.goto("/");
    // Journal d'activité (A8.4, test transversal) : chaque action sensible faite plus haut (A3 à A7)
    // y est inscrite, avec son auteur ; l'écran la montre, dépliable, sans aucune action.
    for (const action of [
      "user.deactivate",
      "user.reactivate",
      "user.send_reset_code",
      "bill.pdf_download",
      "bill.cancel",
      "bill.reissue",
      "payment.recheck",
      "dispute.open",
      "dispute.resolve",
      "meter.anomaly_control",
      "meter.anomaly_dismiss",
      "announcement.create",
      "announcement.cancel",
      "alerts.settings",
    ]) {
      await expectJournal(page, action, "Administrateur Démo");
    }
    await page
      .getByRole("navigation", { name: "Menu principal" })
      .getByRole("link", { name: "Journal d’activité" })
      .click();
    await page.getByLabel("Auteur").selectOption("team");
    await expect(page).toHaveURL(/\/journal\?actor=team$/);
    const journalList = page.getByRole("list", { name: "Journal d’activité" });
    const lastLine = journalList.getByRole("button", { name: /Administrateur Démo/ }).first();
    await lastLine.click();
    await expect(lastLine).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText("Avant", { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/^Adresse IP /).first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^(supprimer|modifier|effacer|exporter)/i }),
    ).toHaveCount(0);
    await expectAccessible(page);
    await capture(page, "journal");
    // Nom : normalisé par l'API, l'en-tête suit, et il reste après rechargement (en DERNIER : les
    // parcours précédents attendent « Administrateur Démo » au journal).
    await page.getByRole("link", { name: "Mon compte" }).click();
    await page.getByRole("button", { name: "Modifier le nom" }).click();
    await page.getByLabel("Nom complet").fill("  Administrateur   Principal ");
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByText("Nom enregistré.")).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("region", { name: "Profil" }).getByText("Administrateur Principal"),
    ).toBeVisible();
  });
});
