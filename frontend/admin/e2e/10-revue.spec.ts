// Revue des écrans (A10.1) du support et de l'admin, avec leurs sessions (01-connexion) : aucune
// connexion de plus. Placée AVANT 11-mot-de-passe, dont le super admin réinitialise la double
// authentification de l'admin (ce qui ferme ses sessions). Chaque écran à 1440 et 390 px (axe, pas
// de défilement horizontal, focus visible au clavier), le lien d'évitement et le menu au clavier,
// les états de la charte (vide, erreur avec « Réessayer », introuvable, page inconnue, accès
// refusé), le poids des pages.
import { writeFileSync } from "node:fs";
import path from "node:path";

import { capture } from "./support/capture";
import { ready, reviewScreens } from "./support/review";
import { expect, expectAccessible, test } from "./support/test";

test.describe("support", () => {
  test.use({ session: "support" });

  test("revue de chaque écran du support : axe à 1440 et 390 px, clavier, accès refusé", async ({
    page,
  }) => {
    await reviewScreens(page, "support");
  });
});

test.describe("admin", () => {
  test.use({ session: "admin" });

  test("revue de chaque écran de l’admin : axe à 1440 et 390 px, clavier", async ({ page }) => {
    await reviewScreens(page, "admin");
  });

  test("lien d’évitement, puis menu au clavier", async ({ page }) => {
    await page.goto("/");
    await ready(page, "Tableau de bord");
    // Premier Tab : « Aller au contenu », visible ; Entrée amène le focus au contenu.
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Aller au contenu" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.locator("#contenu")).toBeFocused();
    // Le menu se parcourt au clavier : Entrée sur « Factures » ouvre l'écran.
    await page.goto("/");
    await ready(page, "Tableau de bord");
    const menu = page.getByRole("navigation", { name: "Menu principal" });
    const bills = menu.getByRole("link", { name: /^Factures/ });
    for (
      let index = 0;
      index < 20 && !(await bills.evaluate((link) => link === document.activeElement));
      index += 1
    ) {
      await page.keyboard.press("Tab");
    }
    await expect(bills).toBeFocused();
    await page.keyboard.press("Enter");
    await ready(page, "Factures");
  });

  test("états : vide, erreur puis « Réessayer », introuvable, page inconnue", async ({ page }) => {
    // Vide : une recherche sans résultat.
    await page.goto("/utilisateurs?q=zzzzzzzz");
    await expect(
      page.getByText("Aucun utilisateur ne correspond à cette recherche."),
    ).toBeVisible();
    await expectAccessible(page);

    // Erreur : l'API ne répond pas pour cette liste ; « Réessayer » la recharge une fois revenue.
    await page.route("**/api/v1/admin/bills?**", (route) => route.abort("connectionrefused"));
    await page.goto("/factures");
    const error = page.getByRole("alert").filter({ hasText: "Impossible de charger ces données" });
    await expect(error).toBeVisible();
    await expectAccessible(page);
    await capture(page, "etat-erreur");
    await page.unroute("**/api/v1/admin/bills?**");
    await error.getByRole("button", { name: "Réessayer" }).click();
    await expect(page.getByRole("table", { name: "Factures" })).toBeVisible();
    await expect(error).toHaveCount(0);

    // Introuvable : les trois écrans de détail, puis une adresse inconnue.
    for (const [url, title] of [
      ["/utilisateurs/99999999", "Ce compte n’existe pas"],
      ["/factures/99999999", "Cette facture n’existe pas"],
      ["/transactions/99999999", "Cette transaction n’existe pas"],
    ] as const) {
      await page.goto(url);
      await expect(page.getByText(title)).toBeVisible();
      await expectAccessible(page);
    }
    await page.goto("/page-qui-n-existe-pas");
    await expect(page.getByRole("heading", { level: 1, name: "Page introuvable" })).toBeVisible();
    await expectAccessible(page);
  });

  test("poids des pages (premier chargement, sans cache)", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "mesure par le protocole de Chromium");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    const weights: { page: string; total_ko: number; js_ko: number; requetes: number }[] = [];
    for (const [url, title] of [
      ["/", "Tableau de bord"],
      ["/utilisateurs", "Utilisateurs"],
      ["/factures", "Factures"],
      ["/transactions", "Transactions"],
      ["/journal", "Journal d’activité"],
    ] as const) {
      await page.goto(url);
      await ready(page, title);
      const sizes = await page.evaluate(() => {
        const entries = [
          ...performance.getEntriesByType("navigation"),
          ...performance.getEntriesByType("resource"),
        ] as PerformanceResourceTiming[];
        const own = entries.filter((entry) => !entry.name.includes("/api/v1/"));
        return {
          total: own.reduce((sum, entry) => sum + entry.transferSize, 0),
          js: own
            .filter((entry) => entry.initiatorType === "script" || entry.name.endsWith(".js"))
            .reduce((sum, entry) => sum + entry.transferSize, 0),
          count: own.length,
        };
      });
      weights.push({
        page: url,
        total_ko: Math.round(sizes.total / 1024),
        js_ko: Math.round(sizes.js / 1024),
        requetes: sizes.count,
      });
    }
    writeFileSync(
      path.join(process.cwd(), "build", "e2e", "poids-des-pages.json"),
      JSON.stringify(weights, null, 2),
    );
    console.info(
      `Poids des pages (sans les réponses de l'API) :\n  ${weights
        .map(
          (weight) =>
            `${weight.page} : ${weight.total_ko} Ko dont ${weight.js_ko} Ko de JS, ${weight.requetes} requêtes`,
        )
        .join("\n  ")}`,
    );
    // Garde-fou large : une page du back-office reste sous 1,5 Mo transférés au premier chargement.
    for (const weight of weights) expect(weight.total_ko, weight.page).toBeLessThan(1536);
  });
});
