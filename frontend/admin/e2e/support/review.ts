// Revue des écrans (A10.1) : outils communs aux parcours de revue (10-revue, 12-revue-super-admin).
// Pour chaque rôle, CHAQUE écran qu'il peut ouvrir, à 1440 px puis à 390 px : axe (WCAG 2.1 A et
// AA, dont le contraste), pas de défilement horizontal de la page, focus visible sur chaque élément
// atteint au clavier.
import type { Page } from "@playwright/test";

import { apiGet } from "./journal";
import { expect, expectAccessible, test } from "./test";

type Screen = { path: string; title: string | RegExp; denied?: boolean };

export const DESKTOP = { width: 1440, height: 900 };
export const PHONE = { width: 390, height: 844 };

/** Identifiants réels de la base de test, pour les écrans de détail. */
export async function detailIds(page: Page) {
  const firstId = async (url: string) => {
    const response = await apiGet(page, url);
    expect(response.status(), url).toBe(200);
    return ((await response.json()) as { items: { id: number }[] }).items[0]!.id;
  };
  return {
    user: await firstId("/api/v1/admin/users?size=1&kind=client"),
    bill: await firstId("/api/v1/admin/bills?size=1"),
    transaction: await firstId("/api/v1/admin/transactions?size=1"),
  };
}

export function screensFor(
  role: "support" | "admin" | "super_admin",
  ids: Awaited<ReturnType<typeof detailIds>>,
): Screen[] {
  const staff = role === "support";
  return [
    { path: "/", title: "Tableau de bord" },
    { path: "/utilisateurs", title: "Utilisateurs" },
    { path: `/utilisateurs/${ids.user}`, title: /./ },
    { path: "/compteurs", title: "Compteurs" },
    { path: "/factures", title: "Factures" },
    { path: `/factures/${ids.bill}`, title: /./ },
    { path: "/transactions", title: "Transactions" },
    { path: `/transactions/${ids.transaction}`, title: /./ },
    { path: "/notifications", title: "Notifications" },
    { path: "/journal", title: "Journal d’activité", denied: staff },
    ...(staff
      ? []
      : [
          { path: "/parametres?onglet=equipe", title: "Paramètres et rôles" },
          { path: "/parametres?onglet=integrations", title: "Paramètres et rôles" },
        ]),
    { path: "/parametres?onglet=permissions", title: "Paramètres et rôles" },
    { path: "/parametres?onglet=tarifs", title: "Paramètres et rôles" },
    { path: "/mon-compte", title: "Mon compte" },
  ];
}

/** Requêtes vers l'API en cours, par page (suivies depuis `trackApi`). */
const pendingApi = new WeakMap<Page, Set<string>>();

/**
 * Suit les requêtes vers l'API de la page. « Réseau au repos » (`networkidle`) ne convient pas
 * ici : Next précharge les pages des liens visibles (`?_rsc=`), et ces préchargements gardent le
 * réseau occupé sans rien changer à l'écran (vu le 30/11/2026 sur le tableau de bord).
 */
export function trackApi(page: Page): void {
  if (pendingApi.has(page)) return;
  const pending = new Set<string>();
  pendingApi.set(page, pending);
  const id = (request: { url(): string; method(): string }) =>
    `${request.method()} ${request.url()}`;
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/")) pending.add(id(request));
  });
  const done = (request: { url(): string; method(): string }) => pending.delete(id(request));
  page.on("requestfinished", done);
  page.on("requestfailed", done);
}

/** Plus aucune requête vers l'API en cours, pendant au moins 300 ms d'affilée. */
export async function apiSettled(page: Page): Promise<void> {
  const pending = pendingApi.get(page);
  if (!pending) throw new Error("trackApi(page) d'abord");
  await expect
    .poll(
      async () => {
        if (pending.size === 0) await page.waitForTimeout(300);
        return [...pending].join(" ; ");
      },
      { message: "requêtes vers l'API terminées", timeout: 20_000 },
    )
    .toBe("");
}

/** Page prête : titre affiché, plus de requête vers l'API en cours, plus de squelette. */
export async function ready(page: Page, title: string | RegExp): Promise<void> {
  trackApi(page);
  await expect(page.getByRole("heading", { level: 1, name: title }).first()).toBeVisible();
  await apiSettled(page);
  await expect(page.locator("main .animate-pulse")).toHaveCount(0);
}

/** Aucun défilement horizontal de la page entière (les tableaux larges défilent dans leur cadre). */
export async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  const width = await page.evaluate(() => window.innerWidth);
  expect(
    overflow,
    `défilement horizontal de ${new URL(page.url()).pathname} à ${width} px`,
  ).toBeLessThanOrEqual(1);
}

/**
 * Tout au clavier, avec un focus visible : depuis le début du contenu, `presses` appuis sur Tab ;
 * chaque élément atteint doit montrer le focus (contour ou ombre de la charte) et être à l'écran.
 */
export async function expectVisibleFocus(page: Page, presses = 25): Promise<number> {
  await page.locator("#contenu").focus();
  const seen = new Set<string>();
  for (let index = 0; index < presses; index += 1) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      if (!element || element === document.body) return null;
      // Le focus se voit sur l'élément, ou sur son cadre (champ de recherche : le contour est
      // posé sur le cadre qui l'entoure).
      const shows = (node: Element | null) => {
        if (!node) return { outline: false, shadow: false };
        const style = getComputedStyle(node);
        return {
          outline: style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0,
          shadow: style.boxShadow !== "none",
        };
      };
      const own = shows(element);
      const frame = shows(element.parentElement);
      const box = element.getBoundingClientRect();
      return {
        label: `${element.tagName.toLowerCase()}${element.getAttribute("type") ? `[type=${element.getAttribute("type")}]` : ""}${element.id ? `#${element.id}` : ""} « ${(element.getAttribute("aria-label") ?? (element as HTMLInputElement).labels?.[0]?.textContent ?? element.textContent ?? "").trim().slice(0, 40)} » (${getComputedStyle(element).outlineStyle} ${getComputedStyle(element).outlineWidth})`,
        outline: own.outline || frame.outline,
        shadow: own.shadow || frame.shadow,
        visible: box.width > 0 && box.height > 0,
      };
    });
    if (!focused) break;
    expect(
      focused.outline || focused.shadow,
      `focus visible sur ${focused.label} (${new URL(page.url()).pathname})`,
    ).toBe(true);
    expect(focused.visible, `élément focalisé à l'écran : ${focused.label}`).toBe(true);
    seen.add(focused.label);
  }
  return seen.size;
}

export async function reviewScreens(page: Page, role: "support" | "admin" | "super_admin") {
  test.setTimeout(420_000);
  trackApi(page);
  await page.goto("/");
  // Page prête d'abord : si le jeton d'accès a expiré, la page renouvelle elle-même la session ;
  // une lecture de l'API pendant ce renouvellement le couperait (session perdue).
  await ready(page, "Tableau de bord");
  const ids = await detailIds(page);
  const report: string[] = [];
  for (const screen of screensFor(role, ids)) {
    await page.setViewportSize(DESKTOP);
    await page.goto(screen.path);
    if (screen.denied) {
      await expect(page.getByText("Accès refusé", { exact: true })).toBeVisible();
    } else {
      await ready(page, screen.title);
    }
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    const focusable = await expectVisibleFocus(page);

    await page.setViewportSize(PHONE);
    await apiSettled(page);
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
    report.push(`${screen.path} : axe 1440 et 390 px, ${focusable} éléments au clavier`);
  }
  await page.setViewportSize(DESKTOP);
  console.info(`Revue ${role} :\n  ${report.join("\n  ")}`);
}
