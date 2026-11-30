// Lecture du journal d'activité PAR L'API, avec la session de la page (admin ou super admin) : la
// preuve qu'une action sensible y est inscrite, avec son auteur (test transversal A8.4).
import { expect, type APIResponse, type Page } from "@playwright/test";

type Entry = { action: string; label: string; actor: { full_name: string } | null };

/**
 * Lecture directe de l'API avec les cookies de la page. `page.request` ne renouvelle pas la session :
 * si le jeton d'accès d'une minute de l'API de test a expiré (401), la page est relue — elle
 * renouvelle la session comme pour quelqu'un qui continue à travailler — puis la lecture est refaite.
 */
export async function apiGet(page: Page, path: string): Promise<APIResponse> {
  const response = await page.request.get(path);
  if (response.status() !== 401) return response;
  await page.reload();
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
  return page.request.get(path);
}

/** Dernière ligne du journal pour cette action ; vérifie qu'elle existe et qui en est l'auteur. */
export async function expectJournal(page: Page, action: string, actor: string): Promise<Entry> {
  const response = await apiGet(page, `/api/v1/admin/audit-logs?action=${action}&size=1`);
  expect(response.status(), `journal : ${action}`).toBe(200);
  const journal = (await response.json()) as { total: number; items: Entry[] };
  expect(journal.total, `journal : ${action}`).toBeGreaterThan(0);
  const latest = journal.items[0]!;
  expect(latest.actor?.full_name, `auteur de ${action}`).toBe(actor);
  return latest;
}
