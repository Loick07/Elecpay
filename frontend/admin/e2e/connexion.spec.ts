// Connexion au back-office sur l'API de test : sans session, client refusé, mauvais mot de passe,
// support (sans double authentification), admin (mot de passe puis code), cookies de session sûrs,
// Mon compte (nouveaux codes de secours, nom).
import { capture } from "./support/capture";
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
}) => {
  // Parcours long (une seule connexion pour A1 à A4 : budget de connexions) : 4 min au plus.
  test.setTimeout(240_000);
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
  await expect(page.getByText("Cet écran arrive à l’étape A8 du back-office.")).toBeVisible();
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
