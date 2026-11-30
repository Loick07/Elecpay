// `test` de Playwright avec deux contrôles AUTOMATIQUES sur chaque page de chaque test :
// - aucune violation de la CSP (le serveur de production l'applique, nonce compris) ;
// - aucune erreur JavaScript (`pageerror`).
// Et `expectAccessible(page)` : axe (WCAG 2.1 A et AA), aucune violation acceptée.
// Option `session` (`test.use({ session: "admin" })`) : le test reprend la session enregistrée de ce
// rôle (`support/sessions.ts`) au lieu de se connecter, puis la réenregistre à la fin.
import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type Page } from "@playwright/test";

import { type SessionRole, sessionFile, storeSession, trackContextApi } from "./sessions";

type Guards = { pageGuards: void };
type Options = { session: SessionRole | null };

export const test = base.extend<Guards & Options>({
  session: [null, { option: true }],
  storageState: async ({ session, storageState }, provide) => {
    await provide(session ? sessionFile(session) : storageState);
  },
  pageGuards: [
    async ({ context, session }, use) => {
      const problems: string[] = [];
      trackContextApi(context);
      await context.addInitScript(() => {
        document.addEventListener("securitypolicyviolation", (event) => {
          console.error(
            `CSP-VIOLATION ${event.violatedDirective} ${location.pathname} ${event.sourceFile}:${event.lineNumber}`,
          );
        });
      });
      context.on("page", (page) => watch(page, problems));
      for (const page of context.pages()) watch(page, problems);
      await use();
      // Jetons tournés pendant le test : le parcours suivant part de la session la plus récente.
      if (session) await storeSession(context, session);
      expect(problems, "violations de la CSP ou erreurs JavaScript").toEqual([]);
    },
    { auto: true },
  ],
});

function watch(page: Page, problems: string[]): void {
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().startsWith("CSP-VIOLATION")) {
      problems.push(message.text());
    }
  });
  page.on("pageerror", (error) => problems.push(`pageerror : ${error.message}`));
}

let axeSkipNoticed = false;

/**
 * Accessibilité de la page affichée (axe, WCAG 2.1 A et AA). Sous Firefox (passage local,
 * DA10.2), axe fait planter la page de Playwright (« Page crashed », vu le 30/11/2026) : il n'y
 * est pas lancé. Ses règles portent sur le code de la page, le même partout ; elles sont vérifiées
 * dans Edge en local et dans Chromium dans la CI. Firefox vérifie que tout FONCTIONNE.
 */
export async function expectAccessible(page: Page): Promise<void> {
  if (page.context().browser()?.browserType().name() === "firefox") {
    if (!axeSkipNoticed) {
      console.info("Firefox : axe non lancé (vérifié dans Edge et dans la CI).");
      axeSkipNoticed = true;
    }
    return;
  }
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const violations = results.violations.map(
    (violation) =>
      `${violation.id} (${violation.impact}) : ${violation.help} — ${violation.nodes
        .map((node) => node.target.join(" "))
        .join(", ")}`,
  );
  expect(violations, `accessibilité de ${new URL(page.url()).pathname}`).toEqual([]);
}

export { expect };
