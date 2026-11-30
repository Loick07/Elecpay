// Notifications et annonces (A7), avec les sessions enregistrées par 01-connexion ; le client de
// démo de 05-transactions vérifie qu'une annonce arrive dans l'application.
import { capture } from "./support/capture";
import { apiGet } from "./support/journal";
import { DemoClient } from "./support/client-payments";
import { expect, expectAccessible, test } from "./support/test";

test.describe("support", () => {
  test.use({ session: "support" });

  test("notifications : ni rédaction, ni annulation, alertes en lecture seule", async ({
    page,
  }) => {
    await page.goto("/");
    // Notifications (A7) vues par le support : ni rédaction, ni annulation, alertes en lecture seule.
    await page
      .getByRole("navigation", { name: "Menu principal" })
      .getByRole("link", { name: "Notifications" })
      .click();
    await expect(
      page.getByText(/L’envoi d’annonces est réservé aux administrateurs/),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Nouvelle annonce" })).toHaveCount(0);
    for (const toggle of await page.getByRole("switch").all()) await expect(toggle).toBeDisabled();
    await expectAccessible(page);
  });
});

test.describe("admin", () => {
  test.use({ session: "admin" });

  test("notifications : envoi reçu par le client, programmation puis annulation, alerte", async ({
    page,
    request,
  }) => {
    // Le client de démo des transactions (05), sans nouvelle connexion.
    const client = DemoClient.restore(request);
    await page.goto("/");
    // Notifications (A7) : envoi immédiat (destinataires comptés avant, confirmation) reçu par le
    // client de démo dans l'application ; annonce programmée puis annulée ; une alerte automatique
    // coupée (confirmation) puis rallumée ; tout au journal d'activité.
    await page
      .getByRole("navigation", { name: "Menu principal" })
      .getByRole("link", { name: "Notifications" })
      .click();
    await expect(page.getByRole("button", { name: /^Tous les clients · \d+$/ })).toBeVisible();
    await expect(page.getByText(/^\d+ clients? la recevrai(en)?t maintenant\.$/)).toBeVisible();
    const announcementTitle = "Coupure programmée à Mpita";
    await page.getByLabel("Titre").fill(announcementTitle);
    await page
      .getByLabel("Message")
      .fill("E²C annonce une coupure jeudi de 8 h à 12 h pour des travaux sur le réseau.");
    await expectAccessible(page);
    await capture(page, "notifications");
    await page.getByRole("button", { name: /^Envoyer à \d+ clients?$/ }).click();
    const sendDialog = page.getByRole("alertdialog");
    await expect(sendDialog.getByText(`« ${announcementTitle} »`)).toBeVisible();
    await sendDialog.getByRole("button", { name: "Envoyer maintenant" }).click();
    await expect(page.getByText(/^Annonce envoyée à \d+ clients?\.$/)).toBeVisible();
    const announcementsTable = page.getByRole("table", { name: "Annonces" });
    await expect(announcementsTable.getByText(announcementTitle)).toBeVisible();
    // Reçue par le client dans l'application (écran Notifications).
    expect(await client.notificationTitles()).toContain(announcementTitle);

    await page.getByLabel("Titre").fill("Maintenance dimanche");
    await page.getByLabel("Message").fill("ElecPay sera indisponible dimanche de 2 h à 4 h.");
    await page.getByRole("button", { name: "Programmer" }).click();
    await page.getByRole("button", { name: "Programmer l’envoi" }).click();
    await expect(page.getByText(/^Annonce programmée pour le /)).toBeVisible();
    const scheduledRow = announcementsTable
      .getByRole("row")
      .filter({ hasText: "Maintenance dimanche" });
    await expect(scheduledRow.getByText("programmée")).toBeVisible();
    await expectAccessible(page);
    await capture(page, "annonce-programmee");
    await scheduledRow.getByRole("button", { name: "Annuler l’envoi" }).click();
    await page
      .getByRole("alertdialog", { name: "Annuler l’envoi de cette annonce ?" })
      .getByRole("button", { name: "Annuler l’envoi" })
      .click();
    await expect(page.getByText("Envoi annulé : l’annonce ne partira pas.")).toBeVisible();
    await expect(scheduledRow.getByText(/^annulée le /)).toBeVisible();

    const overdueAlert = page.getByRole("switch", { name: /Facture en retard/ });
    await expect(overdueAlert).toHaveAttribute("aria-checked", "true");
    await overdueAlert.click();
    const cutDialog = page.getByRole("alertdialog", {
      name: "Couper l’alerte « Facture en retard » pour toute la plateforme ?",
    });
    await expectAccessible(page);
    await capture(page, "couper-alerte", "screen");
    await cutDialog.getByRole("button", { name: "Couper l’alerte" }).click();
    await expect(overdueAlert).toHaveAttribute("aria-checked", "false");
    await overdueAlert.click();
    await expect(overdueAlert).toHaveAttribute("aria-checked", "true");
    await expect(page.getByText(/Modifié le .* par Administrateur Démo/)).toBeVisible();
    for (const [action, count] of [
      ["announcement.create", 2],
      ["announcement.cancel", 1],
      ["alerts.settings", 2],
    ] as const) {
      const journal = await apiGet(page, `/api/v1/admin/audit-logs?action=${action}`);
      expect(journal.status(), action).toBe(200);
      expect(((await journal.json()) as { total: number }).total, action).toBe(count);
    }
  });
});
