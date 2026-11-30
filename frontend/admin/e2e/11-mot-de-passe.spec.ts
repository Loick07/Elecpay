// Mot de passe du super admin (un seul compte pour ces parcours, dans l'ordre) : changé dans Mon
// compte (toutes les sessions fermées → reconnexion), puis oublié (code de démo affiché, aucun SMS).
// Puis, avec cette même connexion (budget des tentatives), Paramètres et rôles (A8) : invitation d'un
// membre jusqu'à sa première connexion, changement de son rôle, double authentification d'un membre
// réinitialisée (motif), nouveau tarif ; le journal les montre.
import { capture } from "./support/capture";
import {
  ADMIN_MENU,
  type DemoAccount,
  expectHome,
  menuLabels,
  sessionCookies,
  signIn,
  SUPER_ADMIN,
} from "./support/demo";
import { expectJournal } from "./support/journal";
import { saveSession } from "./support/sessions";
import { expect, expectAccessible, test } from "./support/test";

const CHANGED = "Superviseur2027!";
const RESET = "Superviseur2028!";
/** Membre invité pendant le parcours (support, sans double authentification). */
const INVITED: DemoAccount = { phone: "06 000 09 01", firstName: "Membre", twoFactor: false };
const INVITED_NAME = "Membre Invité Essai";
const INVITED_PASSWORD = "Membre2026!";

test.describe.configure({ mode: "serial" });

test("changé dans Mon compte : déconnexion de partout, puis connexion avec le nouveau", async ({
  page,
}) => {
  await page.goto("/connexion");
  await signIn(page, SUPER_ADMIN);
  await expectHome(page, SUPER_ADMIN);
  await expect.poll(() => menuLabels(page)).toEqual(ADMIN_MENU);
  // Utilisateurs (A3) : le super admin peut agir sur un compte de l'équipe (sans le faire ici).
  await page.goto("/utilisateurs?kind=team&q=Agent");
  await page
    .getByRole("table", { name: "Utilisateurs" })
    .getByRole("link", { name: /Agent Support Démo/ })
    .click();
  await expect(page.getByRole("button", { name: "Désactiver le compte" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Envoyer un code de réinitialisation" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Mon compte" }).click();

  const form = page.getByRole("region", { name: "Mot de passe" });
  await form.getByLabel("Mot de passe actuel").fill("Demo2026!");
  await form.getByLabel("Nouveau mot de passe", { exact: true }).fill(CHANGED);
  await form.getByLabel("Confirmer le nouveau mot de passe").fill(CHANGED);
  await form.getByRole("button", { name: "Changer le mot de passe" }).click();

  await expect(page).toHaveURL(/\/connexion\?raison=mot-de-passe$/);
  await expect(
    page.getByText("Mot de passe changé. Reconnectez-vous avec votre nouveau mot de passe."),
  ).toBeVisible();
  expect(await sessionCookies(page)).toEqual([]);

  await signIn(page, SUPER_ADMIN, CHANGED);
  await expectHome(page, SUPER_ADMIN);
});

test("oublié : code de démo affiché (aucun SMS), nouveau mot de passe, connexion", async ({
  page,
  browser,
}) => {
  // Parcours long (A1 puis A8 avec la même connexion) : 4 min au plus.
  test.setTimeout(240_000);
  await page.goto("/connexion");
  await page.getByRole("link", { name: "Mot de passe oublié ou première connexion ?" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Mot de passe oublié ou première connexion" }),
  ).toBeVisible();
  await page.getByLabel("Numéro de téléphone").fill(SUPER_ADMIN.phone);
  await page.getByRole("button", { name: "Recevoir un code" }).click();

  const demo = page.getByRole("status").filter({ hasText: "Mode démo (aucun SMS envoyé)" });
  await expect(demo).toBeVisible();
  const code = (await demo.locator(".font-mono").textContent())?.trim() ?? "";
  expect(code).toMatch(/^\d{6}$/);
  await expectAccessible(page);
  await capture(page, "mot-de-passe-oublie-code");

  await page.getByLabel("Code reçu par SMS").fill(code);
  await page.getByLabel("Nouveau mot de passe", { exact: true }).fill(RESET);
  await page.getByLabel("Confirmer le mot de passe").fill(RESET);
  await page.getByRole("button", { name: "Enregistrer le mot de passe" }).click();

  await expect(page).toHaveURL(/\/connexion\?raison=reinitialise$/);
  await expect(
    page.getByText("Mot de passe enregistré. Vous pouvez vous connecter."),
  ).toBeVisible();
  await signIn(page, SUPER_ADMIN, RESET);
  await expectHome(page, SUPER_ADMIN);

  // Équipe (A8.2) : invitation d'un membre (support).
  await page.goto("/parametres?onglet=equipe");
  await page.getByRole("button", { name: "Inviter un membre" }).click();
  const invite = page.getByRole("alertdialog", { name: "Inviter un membre de l’équipe" });
  await invite.getByLabel("Nom complet").fill(INVITED_NAME);
  await invite.getByLabel("Numéro de téléphone").fill(INVITED.phone);
  await invite.getByLabel("Support").check();
  await expectAccessible(page);
  await capture(page, "inviter-membre", "screen");
  await invite.getByRole("button", { name: "Inviter" }).click();
  await expect(page.getByText(/^Invitation envoyée : code par SMS au /)).toBeVisible();
  const team = page.getByRole("table", { name: "Équipe" });
  const invited = team.getByRole("row", { name: new RegExp(INVITED_NAME) });
  await expect(invited.getByText("Invitation en attente")).toBeVisible();

  // Sa première connexion, dans un autre navigateur : « Mot de passe oublié ou première
  // connexion » (code de démo affiché), puis connexion (support : sans double authentification).
  const memberContext = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    locale: "fr-FR",
    timezoneId: "Africa/Brazzaville",
  });
  const member = await memberContext.newPage();
  await member.goto("/connexion");
  await member.getByRole("link", { name: "Mot de passe oublié ou première connexion ?" }).click();
  // La page doit être prête : une saisie faite avant serait effacée (vu le 29/11/2026).
  await expect(
    member.getByRole("heading", { level: 1, name: "Mot de passe oublié ou première connexion" }),
  ).toBeVisible();
  await member.waitForLoadState("networkidle");
  await member.getByLabel("Numéro de téléphone").fill(INVITED.phone);
  await expect(member.getByLabel("Numéro de téléphone")).toHaveValue(INVITED.phone);
  await member.getByRole("button", { name: "Recevoir un code" }).click();
  const memberDemo = member.getByRole("status").filter({ hasText: "Mode démo (aucun SMS envoyé)" });
  const memberCode = (await memberDemo.locator(".font-mono").textContent())?.trim() ?? "";
  expect(memberCode).toMatch(/^\d{6}$/);
  await member.getByLabel("Code reçu par SMS").fill(memberCode);
  await member.getByLabel("Nouveau mot de passe", { exact: true }).fill(INVITED_PASSWORD);
  await member.getByLabel("Confirmer le mot de passe").fill(INVITED_PASSWORD);
  await member.getByRole("button", { name: "Enregistrer le mot de passe" }).click();
  await expect(member).toHaveURL(/\/connexion\?raison=reinitialise$/);
  await signIn(member, INVITED, INVITED_PASSWORD);
  await expectHome(member, INVITED);
  await memberContext.close();

  // Le super admin voit la première connexion, puis change le rôle du membre (motif obligatoire).
  await page.reload();
  await expect(invited.getByText("Invitation en attente")).toHaveCount(0);
  await invited.getByRole("button", { name: "Changer le rôle" }).click();
  const roleDialog = page.getByRole("alertdialog", {
    name: `Changer le rôle de ${INVITED_NAME} ?`,
  });
  await roleDialog.getByLabel("Admin", { exact: true }).check();
  await roleDialog.getByRole("button", { name: "Changer le rôle" }).click();
  await expect(roleDialog.getByText("Indiquez le motif.")).toBeVisible();
  await roleDialog.getByLabel("Motif (obligatoire)").fill("Responsable des remboursements");
  await roleDialog.getByRole("button", { name: "Changer le rôle" }).click();
  await expect(page.getByText(`Rôle de ${INVITED_NAME} : Admin.`)).toBeVisible();
  await expect(invited.getByText("À activer à la prochaine connexion")).toBeVisible();

  // Double authentification d'un membre réinitialisée (DA8.2) : motif obligatoire. L'admin de
  // démo n'est plus utilisé par les parcours suivants (session.spec : support).
  const adminRow = team.getByRole("row", { name: /Administrateur/ });
  await adminRow.getByRole("button", { name: "Réinitialiser la double authentification" }).click();
  const resetDialog = page.getByRole("alertdialog", {
    name: /^Réinitialiser la double authentification de /,
  });
  await resetDialog.getByRole("button", { name: "Réinitialiser" }).click();
  await expect(resetDialog.getByText("Indiquez le motif.")).toBeVisible();
  await resetDialog.getByLabel("Motif (obligatoire)").fill("Téléphone perdu, identité vérifiée");
  await resetDialog.getByRole("button", { name: "Réinitialiser" }).click();
  await expect(page.getByText(/^Double authentification de .* réinitialisée/)).toBeVisible();
  await expect(adminRow.getByText("À activer à la prochaine connexion")).toBeVisible();
  await expectAccessible(page);
  await capture(page, "parametres-equipe");

  // Permissions (lues dans l'API) et intégrations (aucun secret).
  await page.getByRole("tab", { name: "Permissions" }).click();
  const matrix = page.getByRole("table", { name: "Permissions par rôle" });
  await expect(
    matrix.getByRole("row", { name: /Marquer une transaction comme réussie/ }).getByText("Jamais"),
  ).toHaveCount(3);
  await page.getByRole("tab", { name: "Intégrations" }).click();
  await expect(page.getByText("Mode démo actif.")).toBeVisible();
  await expectAccessible(page);

  // Tarifs (A8.3) : nouvelle version datée, au plus tôt demain ; les factures émises ne changent pas.
  await page.getByRole("tab", { name: "Tarifs" }).click();
  await page.getByRole("button", { name: "Programmer un nouveau tarif" }).click();
  const tariffDialog = page.getByRole("alertdialog", { name: "Programmer un nouveau tarif" });
  await tariffDialog.getByLabel("Prix du kWh (FCFA)").fill("51,2");
  await tariffDialog
    .getByLabel(/^Source \(obligatoire\)/)
    .fill("Essai de bout en bout : nouvelle grille");
  await expectAccessible(page);
  await capture(page, "tarif-nouveau", "screen");
  await tariffDialog.getByRole("button", { name: "Programmer le tarif" }).click();
  await expect(page.getByText(/^Nouveau tarif .* programmé à partir du /)).toBeVisible();
  await expect(page.getByRole("table", { name: "Tarifs" }).getByText("À venir")).toBeVisible();

  // Au journal, avec l'auteur.
  for (const action of ["team.invite", "team.role", "team.two_factor_reset", "tariff.create"]) {
    await expectJournal(page, action, "Superviseur Démo");
  }
  await page.goto("/journal?domain=team");
  const journal = page.getByRole("list", { name: "Journal d’activité" });
  await expect(journal.getByText(/a invité un membre de l'équipe/).first()).toBeVisible();
  await expect(journal.getByText(/a changé un rôle/).first()).toBeVisible();
  // Session du super admin reprise par la revue des écrans (12-revue-super-admin), sans nouvelle connexion.
  await saveSession(page, "super_admin");
});
