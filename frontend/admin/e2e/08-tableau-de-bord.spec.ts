// Tableau de bord (A9), avec les sessions enregistrées par 01-connexion : aucune connexion de plus.
// Placé APRÈS les transactions (05 : paiements échoués du client de démo) et les compteurs (06),
// pour que « À surveiller » montre plusieurs sortes de points sur les vraies données de test.
import type { Locator, Page } from "@playwright/test";

import { capture } from "./support/capture";
import { apiGet } from "./support/journal";
import { expect, expectAccessible, test } from "./support/test";

/** L'écran ouvert par un point « À surveiller » est bien le bon, d'après son adresse. */
async function expectWatchDestination(page: Page, href: string): Promise<string> {
  if (/^\/transactions\/\d+$/.test(href)) {
    // Le titre de la page est la référence de la transaction : on reconnaît l'écran à ses blocs.
    await expect(page.getByRole("region", { name: /^Rapprochement/ })).toBeVisible();
    return "transaction";
  }
  if (/^\/utilisateurs\/\d+$/.test(href)) {
    // Le titre de la fiche est le nom de la personne : on reconnaît l'écran à ses blocs.
    await expect(
      page.getByRole("heading", { level: 2, name: "Foyers et compteurs" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Journal du compte" })).toBeVisible();
    return "utilisateur";
  }
  if (/^\/compteurs\?compteur=\d+$/.test(href)) {
    await expect(page.getByRole("heading", { level: 1, name: "Compteurs" })).toBeVisible();
    // Le panneau du compteur s'ouvre directement (lien profond `?compteur=`).
    await expect(page.getByRole("button", { name: "Fermer le panneau" })).toBeVisible();
    await expect(
      page.getByRole("table", { name: "Compteurs" }).locator("[aria-current=true]"),
    ).toHaveCount(1);
    return "compteur";
  }
  if (href === "/factures?status=overdue") {
    await expect(page.getByRole("heading", { level: 1, name: "Factures" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^En retard/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    return "factures en retard";
  }
  // Points sans identifiant : la liste filtrée correspondante.
  const lists: [RegExp, string][] = [
    [/^\/transactions\?status=(en_attente|echouee)$/, "Transactions"],
    [/^\/compteurs(\?today=missing)?$/, "Compteurs"],
    [/^\/utilisateurs$/, "Utilisateurs"],
  ];
  for (const [pattern, title] of lists) {
    if (pattern.test(href)) {
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      return `liste ${title.toLowerCase()}`;
    }
  }
  throw new Error(`Point « À surveiller » vers une adresse inattendue : ${href}`);
}

async function watchLinks(page: Page): Promise<Locator> {
  const watch = page.getByRole("region", { name: "À surveiller" });
  await expect(watch).toBeVisible();
  return watch.getByRole("link");
}

test.describe("support", () => {
  test.use({ session: "support" });

  test("tableau de bord : lecture seule, sans lien vers le journal (admin)", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Tableau de bord" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Indicateurs" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Activité récente de l’équipe" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Journal complet" })).toHaveCount(0);
    await expectAccessible(page);
  });
});

test.describe("admin", () => {
  test.use({ session: "admin" });

  test("tableau de bord : indicateurs, équivalents en texte, chaque point « À surveiller » mène au bon écran", async ({
    page,
  }) => {
    await page.goto("/");
    // L'accueil est le tableau de bord ; l'accueil provisoire (A1) a disparu.
    await expect(page.getByRole("heading", { level: 1, name: "Tableau de bord" })).toBeVisible();
    await expect(page.getByText(/Le tableau de bord arrive/)).toHaveCount(0);
    await expect(page.getByText(/\(mois en cours\)$/)).toBeVisible();
    const kpis = page.getByRole("region", { name: "Indicateurs" });
    await expect(kpis.getByRole("link")).toHaveCount(4);

    // Équivalents en texte des deux graphiques.
    const chart = page.getByRole("img", { name: /^Encaissements des 30 derniers jours : / });
    await expect(chart).toBeVisible();
    await page.getByText("Voir les montants jour par jour").click();
    const days = page.getByRole("table", { name: /jour par jour/ });
    await expect(days.getByRole("row")).toHaveCount(31);
    await expect(page.getByRole("img", { name: /factures : / })).toBeVisible();
    await expectAccessible(page);
    await capture(page, "tableau-de-bord");

    // « À surveiller » : chaque point, ouvert l'un après l'autre, mène au bon écran.
    const links = await watchLinks(page);
    const count = await links.count();
    // Au moins les retards de plus de 30 jours du seed ; dans le passage complet, aussi les
    // échecs répétés du client de démo (parcours 05).
    expect(count, "les données de test donnent des points à surveiller").toBeGreaterThanOrEqual(1);
    const seen: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const link = (await watchLinks(page)).nth(index);
      const href = (await link.getAttribute("href")) ?? "";
      await link.click();
      await expect(page).toHaveURL((url) => `${url.pathname}${url.search}` === href);
      seen.push(await expectWatchDestination(page, href));
      await page.goBack();
      await expect(page.getByRole("heading", { level: 1, name: "Tableau de bord" })).toBeVisible();
    }
    console.info(`Points « À surveiller » ouverts : ${seen.join(", ")}`);

    // Écrans d'arrivée des points absents des données de test (paiement bloqué depuis plus de
    // 10 min, relevé anormal récent, facture non émise) : les mêmes adresses que `watchTarget`,
    // avec de vrais identifiants lus dans l'API de test.
    const firstId = async (path: string) => {
      const response = await apiGet(page, path);
      expect(response.status(), path).toBe(200);
      return ((await response.json()) as { items: { id: number }[] }).items[0]!.id;
    };
    for (const href of [
      `/transactions/${await firstId("/api/v1/admin/transactions?size=1")}`,
      `/compteurs?compteur=${await firstId("/api/v1/admin/meters?size=1")}`,
    ]) {
      await page.goto(href);
      seen.push(await expectWatchDestination(page, href));
    }
    await page.goto("/");

    // Un indicateur ouvre sa liste filtrée.
    await kpis.getByRole("link", { name: /Transactions en attente/ }).click();
    await expect(page).toHaveURL(/\/transactions\?status=en_attente$/);
    await page.goBack();

    // Activité de l'équipe : les actions des parcours précédents, et le journal complet (admin).
    const activity = page.getByRole("region", { name: "Activité récente de l’équipe" });
    await expect(activity.getByRole("listitem").first()).toBeVisible();
    await activity.getByRole("link", { name: "Journal complet" }).click();
    await expect(page).toHaveURL(/\/journal$/);
  });
});
