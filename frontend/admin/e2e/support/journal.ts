// Lecture du journal d'activité PAR L'API, avec la session de la page (admin ou super admin) : la
// preuve qu'une action sensible y est inscrite, avec son auteur (test transversal A8.4).
import { expect, type Page } from "@playwright/test";

type Entry = { action: string; label: string; actor: { full_name: string } | null };

/** Dernière ligne du journal pour cette action ; vérifie qu'elle existe et qui en est l'auteur. */
export async function expectJournal(page: Page, action: string, actor: string): Promise<Entry> {
  const response = await page.request.get(`/api/v1/admin/audit-logs?action=${action}&size=1`);
  expect(response.status(), `journal : ${action}`).toBe(200);
  const journal = (await response.json()) as { total: number; items: Entry[] };
  expect(journal.total, `journal : ${action}`).toBeGreaterThan(0);
  const latest = journal.items[0]!;
  expect(latest.actor?.full_name, `auteur de ${action}`).toBe(actor);
  return latest;
}
