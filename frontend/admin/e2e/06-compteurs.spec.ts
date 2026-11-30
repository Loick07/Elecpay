// Compteurs (A6), avec les sessions enregistrées par 01-connexion.
import { capture } from "./support/capture";
import { apiGet } from "./support/journal";
import { expect, expectAccessible, test } from "./support/test";

test.describe("support", () => {
  test.use({ session: "support" });

  test("compteurs : anomalie et explication, aucune action", async ({ page }) => {
    await page.goto("/");
    // Compteurs (A6) vus par le support : l'anomalie et son explication, AUCUNE action.
    await page
      .getByRole("navigation", { name: "Menu principal" })
      .getByRole("link", { name: /^Compteurs/ })
      .click();
    const supportMeters = page.getByRole("table", { name: "Compteurs" });
    const supportAnomaly = supportMeters.getByRole("row").filter({ hasText: /non traitée/ });
    await supportAnomaly.first().getByRole("button").click();
    await expect(page.getByRole("region", { name: "Anomalies" })).toBeVisible();
    await expect(page.getByRole("button", { name: /relevé de contrôle|sans suite/i })).toHaveCount(
      0,
    );
    await expectAccessible(page);
  });
});

test.describe("admin", () => {
  test.use({ session: "admin" });

  test("compteurs : relevé de contrôle puis classée sans suite, au journal", async ({ page }) => {
    await page.goto("/");
    // Compteurs (A6) : l'anomalie de relevé des données de démo, traitée par ses deux issues —
    // relevé de contrôle demandé (note facultative), puis classée sans suite (note obligatoire) ;
    // le relevé n'est jamais modifié ; les deux actions au journal d'activité.
    await page
      .getByRole("navigation", { name: "Menu principal" })
      .getByRole("link", { name: /^Compteurs/ })
      .click();
    const meters = page.getByRole("table", { name: "Compteurs" });
    // Un compteur avec UNE anomalie non traitée (les données de démo en ont plusieurs).
    const anomalyRow = meters.getByRole("row").filter({ hasText: /(^|\D)1 anomalie non traitée/ });
    await expect(anomalyRow.first()).toBeVisible();
    await expect(page.getByRole("region", { name: "Compteurs du jour" })).toBeVisible();
    await expectAccessible(page);
    await capture(page, "compteurs");
    await anomalyRow.first().getByRole("button").click();
    const anomalies = page.getByRole("region", { name: "Anomalies" });
    await expect(anomalies.getByText("À traiter").first()).toBeVisible();
    await expectAccessible(page);
    await capture(page, "compteur-anomalie");
    await anomalies.getByRole("button", { name: "Demander un relevé de contrôle" }).first().click();
    const control = page.getByRole("alertdialog");
    await control
      .getByLabel("Note pour le relevé de contrôle (facultative)")
      .fill("Vérifier l’index sur place");
    await control.getByRole("button", { name: "Demander le relevé" }).click();
    await expect(page.getByText("Relevé de contrôle demandé.")).toBeVisible();
    await expect(
      anomalies.getByText(/Relevé de contrôle demandé par Administrateur Démo/).first(),
    ).toBeVisible();
    await expect(
      anomalies.getByRole("button", { name: "Demander un relevé de contrôle" }),
    ).toHaveCount(0);
    await anomalies.getByRole("button", { name: "Classer sans suite" }).first().click();
    const dismiss = page.getByRole("alertdialog");
    await dismiss.getByRole("button", { name: "Classer sans suite" }).click();
    await expect(dismiss.getByText("Indiquez la note.")).toBeVisible();
    await expectAccessible(page);
    await capture(page, "classer-sans-suite", "screen");
    await dismiss
      .getByLabel("Note (obligatoire) : pourquoi sans suite")
      .fill("Erreur de lecture ponctuelle, relevé suivant normal");
    await dismiss.getByRole("button", { name: "Classer sans suite" }).click();
    await expect(page.getByText("Anomalie classée sans suite.")).toBeVisible();
    // Au journal (l'écran du journal arrive en A8 : lu ici par l'API, avec la session de l'admin).
    for (const action of ["meter.anomaly_control", "meter.anomaly_dismiss"]) {
      const journal = await apiGet(page, `/api/v1/admin/audit-logs?action=${action}`);
      expect(journal.status(), action).toBe(200);
      const entries = (await journal.json()) as { total: number; items: { label: string }[] };
      expect(entries.total, action).toBe(1);
    }
  });
});
