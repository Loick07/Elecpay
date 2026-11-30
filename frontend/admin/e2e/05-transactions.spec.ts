// Transactions et rapprochement (A5), avec les sessions enregistrées par 01-connexion ; le client
// de démo paie sur l'API de test (support/client-payments.ts).
import { capture } from "./support/capture";
import { DemoClient, TEST_NUMBERS, waitForOperator } from "./support/client-payments";
import { expect, expectAccessible, test } from "./support/test";

test.describe("support", () => {
  test.use({ session: "support" });

  test("transactions : liste et rapprochement consultables, aucune action", async ({ page }) => {
    await page.goto("/");
    // Transactions (A5) vues par le support : liste et rapprochement consultables, numéros masqués,
    // AUCUNE action (ni relance, ni litige) ; jamais « Marquer comme payée ».
    await page
      .getByRole("navigation", { name: "Menu principal" })
      .getByRole("link", { name: /^Transactions/ })
      .click();
    const supportTransactions = page.getByRole("table", { name: "Transactions" });
    await expect(supportTransactions.getByRole("link").first()).toBeVisible();
    await expect(supportTransactions.getByText(/\*\*\*/).first()).toBeVisible();
    await expect(page.getByRole("region", { name: /^Indicateurs du / })).toBeVisible();
    await expectAccessible(page);
    await supportTransactions.getByRole("link").first().click();
    await expect(page).toHaveURL(/\/transactions\/\d+$/);
    await expect(
      page.getByRole("region", { name: "Rapprochement ElecPay ↔ opérateur" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Relancer la vérification|litige|Marquer|Forcer/i }),
    ).toHaveCount(0);
    await expect(page.locator("main input, main textarea, main select")).toHaveCount(0);
    await expectAccessible(page);
  });
});

test.describe("admin", () => {
  test.use({ session: "admin" });

  test("transactions : relance (refus, injoignable, réussite), litige ouvert puis clos", async ({
    page,
    request,
  }) => {
    // Parcours long (deux paiements du client, attentes de l'opérateur simulé) : 4 min au plus.
    test.setTimeout(240_000);
    // Le client de démo lance deux paiements : l'un injoignable dès la demande (échoué, sans
    // référence chez l'opérateur), l'autre en attente (PIN saisi, puis « Solde insuffisant »). Sa
    // session est enregistrée pour le parcours des notifications (07).
    const client = new DemoClient(request);
    await client.signIn();
    const unreachable = await client.pay(TEST_NUMBERS.unavailable);
    expect(unreachable.status).toBe("echouee");
    const refused = await client.pay(TEST_NUMBERS.insufficientFunds);
    expect(refused.status).toBe("en_attente");
    await page.goto("/");
    // Transactions (A5) : la transaction en attente du client ; relance → l'opérateur refuse
    // (« Solde insuffisant ») ; litige ouvert (motif trop court refusé) puis clos ; chaque action
    // dans la chronologie (journal). Jamais « Marquer comme payée ».
    await page
      .getByRole("navigation", { name: "Menu principal" })
      .getByRole("link", { name: /^Transactions/ })
      .click();
    await page.getByRole("button", { name: "En attente", exact: true }).click();
    await expect(page).toHaveURL(/\/transactions\?status=en_attente$/);
    const transactions = page.getByRole("table", { name: "Transactions" });
    await expect(transactions.getByRole("link", { name: refused.reference })).toBeVisible();
    await expectAccessible(page);
    await capture(page, "transactions");
    await transactions.getByRole("link", { name: refused.reference }).click();
    await expect(page).toHaveURL(new RegExp(`/transactions/${refused.id}$`));
    const header = page.getByRole("region", { name: "Transaction", exact: true });
    const comparison = page.getByRole("region", { name: "Rapprochement ElecPay ↔ opérateur" });
    const timeline = page.getByRole("complementary", { name: "Chronologie" });
    await expect(comparison.getByText(/Jamais vérifiée par l’équipe/)).toBeVisible();
    await expect(page.getByText(/relue automatiquement toutes les 10 s/)).toBeVisible();
    await expect(page.getByRole("button", { name: /Marquer|Forcer/i })).toHaveCount(0);
    await expectAccessible(page);
    await capture(page, "transaction-detail");
    await waitForOperator(refused);
    const recheck = page.getByRole("button", {
      name: "Relancer la vérification auprès de l’opérateur",
    });
    await recheck.click();
    await expect(
      page.getByText("L'opérateur a refusé le débit : la facture redevient payable."),
    ).toBeVisible();
    await expect(header.getByText("Échouée")).toBeVisible();
    await expect(comparison.getByText("Débit refusé")).toBeVisible();
    await expect(comparison.getByText("Rapprochée")).toBeVisible();
    await expect(
      timeline.getByText("Administrateur Démo a relancé la vérification d'une transaction"),
    ).toBeVisible();

    await page.getByRole("button", { name: "Ouvrir un litige" }).click();
    const openDispute = page.getByRole("alertdialog", {
      name: `Ouvrir un litige sur ${refused.reference} ?`,
    });
    await openDispute.getByLabel("Motif (obligatoire)").fill("Débité");
    await openDispute.getByRole("button", { name: "Ouvrir le litige" }).click();
    await expect(openDispute.getByText("Motif trop court : 10 caractères minimum.")).toBeVisible();
    await openDispute
      .getByLabel("Motif (obligatoire)")
      .fill("Le client affirme avoir été débité pour cette facture");
    await openDispute.getByLabel(/Référence du SMS/).fill("MP261129.0915.A10001");
    await expectAccessible(page);
    await capture(page, "litige", "screen");
    await openDispute.getByRole("button", { name: "Ouvrir le litige" }).click();
    await expect(
      page.getByText("Litige ouvert. La transaction et la facture ne changent pas."),
    ).toBeVisible();
    const disputes = page.getByRole("region", { name: "Litiges" });
    await expect(disputes.getByText("Litige ouvert")).toBeVisible();
    await expect(timeline.getByText("Administrateur Démo a ouvert un litige")).toBeVisible();
    await disputes.getByRole("button", { name: "Clore le litige" }).click();
    const closeDispute = page.getByRole("alertdialog", {
      name: `Clore le litige sur ${refused.reference} ?`,
    });
    await closeDispute.getByLabel("Aucun débit chez l’opérateur").check();
    await closeDispute
      .getByLabel("Note (obligatoire)")
      .fill("MTN confirme : aucun débit sur ce numéro");
    await closeDispute.getByRole("button", { name: "Clore le litige" }).click();
    await expect(page.getByText(/^Litige clos\./)).toBeVisible();
    await expect(disputes.getByText("Litige clos")).toBeVisible();
    await expect(timeline.getByText("Administrateur Démo a clos un litige")).toBeVisible();
    // Un litige ne change ni la transaction ni la facture.
    await expect(header.getByText("Échouée")).toBeVisible();

    // Nouveau paiement du client (numéro ordinaire : l'opérateur simulé confirme). Détail relu tout
    // seul toutes les 10 s tant qu'il est en attente (DA2.3), plus jamais ensuite.
    const paid = await client.pay(TEST_NUMBERS.success);
    expect(paid.status).toBe("en_attente");
    await page.goto(`/transactions/${paid.id}`);
    const detailRead = (url: string, method: string) =>
      method === "GET" && new URL(url).pathname === `/api/v1/admin/transactions/${paid.id}`;
    await expect(page.getByText(/relue automatiquement toutes les 10 s/)).toBeVisible();
    await page.waitForRequest((asked) => detailRead(asked.url(), asked.method()), {
      timeout: 15_000,
    });
    await waitForOperator(paid);
    // Opérateur injoignable : réponse 503 simulée DANS LE NAVIGATEUR (le prestataire simulé ne
    // devient pas injoignable pour un paiement déjà accepté) ; rien n'est modifié.
    const recheckRoute = `**/api/v1/admin/transactions/${paid.id}/recheck`;
    await page.route(recheckRoute, (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        headers: { "x-request-id": "e2e-operateur-injoignable" },
        body: JSON.stringify({
          error: {
            code: "PAYMENT_PROVIDER_UNAVAILABLE",
            message: "Le service de paiement ne répond pas. Réessayez dans quelques instants.",
            details: {},
          },
        }),
      }),
    );
    await recheck.click();
    const unavailable = page.getByRole("alert").filter({ hasText: "ne répond pas" });
    await expect(unavailable).toContainText("rien n’a été modifié. Réessayez plus tard.");
    await expect(unavailable).toContainText("Référence : e2e-operateur-injoignable");
    await expect(header.getByText("En attente")).toBeVisible();
    await page.unroute(recheckRoute);
    await recheck.click();
    await expect(
      page.getByText(
        "L'opérateur a confirmé le débit : paiement réussi, facture payée, reçu émis.",
      ),
    ).toBeVisible();
    await expect(header.getByText("Réussie")).toBeVisible();
    await expect(comparison.getByText("Identique")).toBeVisible();
    await expect(timeline.getByText(/^Paiement confirmé par l'opérateur/)).toBeVisible();
    await expectAccessible(page);
    await capture(page, "relance-reussie");
    let reads = 0;
    const countReads = (asked: { url: () => string; method: () => string }) => {
      if (detailRead(asked.url(), asked.method())) reads += 1;
    };
    page.on("request", countReads);
    // Attente fixe VOULUE : on prouve une ABSENCE (aucune relecture pendant plus de 10 s).
    await page.waitForTimeout(11_000);
    page.off("request", countReads);
    expect(reads).toBe(0);
    await page.getByRole("link", { name: /^Voir la facture N° / }).click();
    await expect(page).toHaveURL(/\/factures\/\d+$/);
    await expect(
      page.getByRole("region", { name: "Facture" }).getByText("Payée", { exact: true }),
    ).toBeVisible();

    // Paiement dont la demande n'a jamais atteint l'opérateur : rien à vérifier.
    await page.goto(`/transactions/${unreachable.id}`);
    await expect(page.getByText(/La demande n’a jamais atteint l’opérateur/)).toBeVisible();
    await expect(page.getByRole("button", { name: /Relancer la vérification/ })).toHaveCount(0);
  });
});
