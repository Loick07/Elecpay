// Connexion au back-office sur l'API de test : sans session, client refusé, mauvais mot de passe,
// support (sans double authentification), admin (mot de passe puis code), cookies de session sûrs,
// Mon compte (nouveaux codes de secours, nom).
import { capture } from "./support/capture";
import { DemoClient, TEST_NUMBERS, waitForOperator } from "./support/client-payments";
import {
  ADMIN,
  ADMIN_MENU,
  CLIENT_PHONE,
  countLoginAttempt,
  DEMO_PASSWORD,
  expectHome,
  freshCode,
  menuLabels,
  sessionCookies,
  signIn,
  STAFF_MENU,
  SUPPORT,
} from "./support/demo";
import { expectJournal } from "./support/journal";
import { expect, expectAccessible, test } from "./support/test";

// Messages de l'écran de connexion (l'annonceur de changement de page de Next porte aussi le rôle
// « alert » : toujours chercher dans la carte).

test("sans session : une page de l’équipe renvoie à la connexion, avec la page demandée", async ({
  page,
}) => {
  await page.goto("/mon-compte");
  await expect(page).toHaveURL(/\/connexion\?retour=%2Fmon-compte$/);
  await expect(page.getByRole("heading", { level: 1, name: "Connexion" })).toBeVisible();
  await expect(page.getByText("Mode démo")).toBeVisible();
  await expectAccessible(page);
  await capture(page, "connexion");
  await page.setViewportSize({ width: 390, height: 844 });
  await expectAccessible(page);
  await capture(page, "connexion-390");
});

test("un client ne peut pas se connecter au back-office", async ({ page }) => {
  await page.goto("/connexion");
  countLoginAttempt();
  await page.getByLabel("Numéro de téléphone").fill(CLIENT_PHONE);
  await page.getByLabel("Mot de passe", { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("region", { name: "Connexion" }).getByRole("alert")).toContainText(
    "Cet espace est réservé à l'équipe ElecPay.",
  );
  await expect(page).toHaveURL(/\/connexion$/);
  expect(await sessionCookies(page)).toEqual([]);
});

test("mauvais mot de passe : refusé, avec la référence à citer", async ({ page }) => {
  await page.goto("/connexion");
  countLoginAttempt();
  await page.getByLabel("Numéro de téléphone").fill(SUPPORT.phone);
  await page.getByLabel("Mot de passe", { exact: true }).fill("Mauvais2026!");
  await page.getByRole("button", { name: "Se connecter" }).click();
  const alert = page.getByRole("region", { name: "Connexion" }).getByRole("alert");
  await expect(alert).toContainText("Numéro ou mot de passe incorrect.");
  await expect(alert).toContainText("Référence :");
  await expectAccessible(page);
  await capture(page, "connexion-refusee");
});

test("support : connecté sans code ; Mon compte recommande la double authentification (DA1.5)", async ({
  page,
}) => {
  await page.goto("/connexion");
  await signIn(page, SUPPORT);
  await expectHome(page, SUPPORT);
  // Cadre (A2) : menu du support, sans le journal d'activité (droits lus dans /admin/permissions).
  await expect.poll(() => menuLabels(page)).toEqual(STAFF_MENU);
  await expect(page.getByRole("link", { name: "Tableau de bord" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expectAccessible(page);
  await capture(page, "accueil-support");

  // Journal ouvert par son adresse : « Accès refusé » (le serveur refuserait de toute façon).
  await page.goto("/journal");
  await expect(page.getByRole("heading", { level: 1, name: "Journal d’activité" })).toBeVisible();
  await expect(page.getByText("Accès refusé")).toBeVisible();
  await expect(page.getByText("Écran en préparation")).toHaveCount(0);
  await expectAccessible(page);
  await capture(page, "acces-refuse");

  // Écran d'essai (A2.3) vu par le support : numéros masqués par l'API, pas d'export (admin).
  await page.goto("/essai-composants");
  const supportTable = page.getByRole("table", { name: "Utilisateurs" });
  await expect(supportTable.getByRole("button").first()).toBeVisible();
  await expect(supportTable.getByText(/\*\*/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Exporter (CSV)" })).toHaveCount(0);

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

  // Compteurs (A6) vus par le support : l'anomalie et son explication, AUCUNE action.
  await page
    .getByRole("navigation", { name: "Menu principal" })
    .getByRole("link", { name: /^Compteurs/ })
    .click();
  const supportMeters = page.getByRole("table", { name: "Compteurs" });
  const supportAnomaly = supportMeters.getByRole("row").filter({ hasText: /non traitée/ });
  await supportAnomaly.first().getByRole("button").click();
  await expect(page.getByRole("region", { name: "Anomalies" })).toBeVisible();
  await expect(page.getByRole("button", { name: /relevé de contrôle|sans suite/i })).toHaveCount(0);
  await expectAccessible(page);

  // Notifications (A7) vues par le support : ni rédaction, ni annulation, alertes en lecture seule.
  await page
    .getByRole("navigation", { name: "Menu principal" })
    .getByRole("link", { name: "Notifications" })
    .click();
  await expect(page.getByText(/L’envoi d’annonces est réservé aux administrateurs/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Nouvelle annonce" })).toHaveCount(0);
  for (const toggle of await page.getByRole("switch").all()) await expect(toggle).toBeDisabled();
  await expectAccessible(page);

  await page.getByRole("link", { name: "Mon compte" }).click();
  await expect(page).toHaveURL(/\/mon-compte$/);
  const twoFactor = page.getByRole("region", { name: "Double authentification" });
  await expect(twoFactor.getByText("Double authentification recommandée.")).toBeVisible();
  await expect(
    twoFactor.getByRole("link", { name: "Configurer la double authentification" }),
  ).toHaveAttribute("href", "/securite?retour=%2Fmon-compte");
  await expectAccessible(page);
  await capture(page, "mon-compte-support");
  await page.setViewportSize({ width: 390, height: 844 });
  await expectAccessible(page);
  await capture(page, "mon-compte-390");
  // Petit écran (DA2.1) : le menu passe au-dessus, replié derrière « Menu ».
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(page.getByRole("navigation", { name: "Menu principal" })).toBeVisible();
  await expectAccessible(page);
  await capture(page, "menu-390", "screen");
  await page.setViewportSize({ width: 1440, height: 900 });

  // Page Sécurité : clé et QR code DESSINÉ par le navigateur (image SVG autonome), sans activer
  // (aucun code saisi : le compte reste sans double authentification pour les autres parcours).
  await twoFactor.getByRole("link", { name: "Configurer la double authentification" }).click();
  await expect(page).toHaveURL(/\/securite\?retour=%2Fmon-compte$/);
  await page.getByRole("button", { name: "Configurer la double authentification" }).click();
  const qr = page.getByRole("img", {
    name: "QR code à scanner avec votre application d’authentification",
  });
  await expect(qr).toBeVisible();
  await expect
    .poll(() => qr.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  await expectAccessible(page);
  await capture(page, "securite-qr-code");
});

test("admin : mot de passe puis code ; cookies sûrs ; nouveaux codes de secours et nom", async ({
  page,
  request,
}) => {
  // Parcours long (une seule connexion pour A1 à A5 : budget de connexions) : 6 min au plus.
  test.setTimeout(360_000);
  // Transactions (A5) : le client de démo lance deux paiements AVANT, pour que l'opérateur simulé
  // ait sa réponse quand l'équipe les vérifie : l'un injoignable dès la demande (échoué, sans
  // référence chez l'opérateur), l'autre en attente (PIN saisi, puis « Solde insuffisant »).
  const client = new DemoClient(request);
  await client.signIn();
  const unreachable = await client.pay(TEST_NUMBERS.unavailable);
  expect(unreachable.status).toBe("echouee");
  const refused = await client.pay(TEST_NUMBERS.insufficientFunds);
  expect(refused.status).toBe("en_attente");

  await page.goto("/connexion");
  countLoginAttempt();
  await page.getByLabel("Numéro de téléphone").fill(ADMIN.phone);
  await page.getByLabel("Mot de passe", { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Double authentification" }),
  ).toBeVisible();
  await expectAccessible(page);
  await capture(page, "connexion-code");
  countLoginAttempt();
  await page.getByLabel("Code de vérification").fill(await freshCode(ADMIN));
  await page.getByRole("button", { name: "Valider le code" }).click();
  await expectHome(page, ADMIN);
  // Cadre (A2) : les huit entrées, dont le journal ; une rubrique pas encore construite.
  await expect.poll(() => menuLabels(page)).toEqual(ADMIN_MENU);
  await page.getByRole("link", { name: "Journal d’activité" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Journal d’activité" })).toBeVisible();
  // Journal (A8) : la connexion de l'admin y est déjà ; aucune action de modification.
  await expect(page.getByRole("list", { name: "Journal d’activité" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^(supprimer|modifier|effacer|exporter)/i }),
  ).toHaveCount(0);
  await expectAccessible(page);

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
  await expect(panel.getByRole("heading", { level: 2, name: "Agent Support Démo" })).toBeFocused();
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
  await page.getByRole("alertdialog").getByRole("button", { name: "Réactiver le compte" }).click();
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
  await expect(page.getByText("Seul un super admin agit sur un compte de l’équipe.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Désactiver le compte" })).toHaveCount(0);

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
    page.getByText("L'opérateur a confirmé le débit : paiement réussi, facture payée, reçu émis."),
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
    const journal = await page.request.get(`/api/v1/admin/audit-logs?action=${action}`);
    expect(journal.status(), action).toBe(200);
    const entries = (await journal.json()) as { total: number; items: { label: string }[] };
    expect(entries.total, action).toBe(1);
  }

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
    const journal = await page.request.get(`/api/v1/admin/audit-logs?action=${action}`);
    expect(journal.status(), action).toBe(200);
    expect(((await journal.json()) as { total: number }).total, action).toBe(count);
  }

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
  // Jetons d'accès d'une minute sur l'API de test : une requête (rechargement) les renouvelle avant
  // de regarder les cookies, comme pour quelqu'un qui continue à travailler.
  await page.reload();
  await expect(journalList).toBeVisible();

  // Cookies de session : jetons illisibles par le code de la page (httpOnly), jamais envoyés en
  // clair ailleurs qu'à ce PC (Secure), jamais par un autre site (SameSite=Strict).
  const cookies = await page.context().cookies();
  const byName = new Map(cookies.map((cookie) => [cookie.name, cookie]));
  expect(await sessionCookies(page)).toEqual(["elecpay_access", "elecpay_csrf", "elecpay_refresh"]);
  for (const name of ["elecpay_access", "elecpay_refresh"]) {
    expect(byName.get(name)).toMatchObject({ httpOnly: true, secure: true, sameSite: "Strict" });
  }
  expect(byName.get("elecpay_csrf")).toMatchObject({ httpOnly: false, sameSite: "Strict" });
  expect(byName.get("elecpay_access")?.path).toBe("/api/v1");
  expect(byName.get("elecpay_refresh")?.path).toBe("/api/v1/auth/web");

  // Mon compte : nouveaux codes de secours (code de l'application), montrés une seule fois.
  await page.getByRole("link", { name: "Mon compte" }).click();
  const twoFactor = page.getByRole("region", { name: "Double authentification" });
  await expect(
    twoFactor.getByText(/^Active depuis le .* code\(s\) de secours restant\(s\)\.$/),
  ).toBeVisible();
  await expectAccessible(page);
  await capture(page, "mon-compte-admin");
  await twoFactor.getByRole("button", { name: "Nouveaux codes de secours" }).click();
  await page.getByLabel("Code à 6 chiffres").fill(await freshCode(ADMIN));
  await page.getByRole("button", { name: "Générer de nouveaux codes" }).click();
  const codes = page.getByRole("list", { name: "Codes de secours" }).getByRole("listitem");
  await expect(codes).toHaveCount(10);
  await expect(codes.first()).toHaveText(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  await expectAccessible(page);
  await capture(page, "nouveaux-codes-de-secours");
  await page.getByLabel("J’ai mis ces codes en lieu sûr.").check();
  await page.getByRole("button", { name: "Terminé" }).click();
  await expect(twoFactor.getByText(/10 code\(s\) de secours restant\(s\)\./)).toBeVisible();

  // Nom : normalisé par l'API, l'en-tête suit, et il reste après rechargement.
  await page.getByRole("button", { name: "Modifier le nom" }).click();
  await page.getByLabel("Nom complet").fill("  Administrateur   Principal ");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Nom enregistré.")).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("region", { name: "Profil" }).getByText("Administrateur Principal"),
  ).toBeVisible();
});
