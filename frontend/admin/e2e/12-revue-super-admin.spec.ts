// Revue des écrans (A10.1) du super admin, avec la session enregistrée à la fin de
// 11-mot-de-passe (aucune connexion de plus) : chaque écran à 1440 et 390 px (axe, pas de
// défilement horizontal, focus visible au clavier).
import { reviewScreens } from "./support/review";
import { test } from "./support/test";

test.describe("super admin", () => {
  test.use({ session: "super_admin" });

  test("revue de chaque écran du super admin : axe à 1440 et 390 px, clavier", async ({ page }) => {
    await reviewScreens(page, "super_admin");
  });
});
