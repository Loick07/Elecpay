// Sessions RÉUTILISÉES entre les parcours (décision de Loick du 30/11/2026) : une vraie connexion par
// rôle (parcours de connexion, `01-connexion.spec.ts`), puis chaque parcours reprend la session de son
// rôle (`test.use({ session: "admin" })`) au lieu de se reconnecter. La limite de l'API (20 tentatives
// par IP et par quart d'heure) ne change pas : ce sont les parcours qui en consomment moins.
//
// Le jeton de rafraîchissement TOURNE à chaque usage : une session reprise est donc réenregistrée à la
// fin de chaque parcours (fixture de `test.ts`), et le suivant part de la plus récente. Les parcours
// tournent l'un après l'autre (un seul navigateur à la fois, `workers: 1`), dans l'ordre des fichiers.
// Les vraies connexions restent pour ce qui teste la connexion elle-même : mot de passe, double
// authentification, reconnexion après une session perdue, déconnexion.
import { mkdirSync } from "node:fs";
import path from "node:path";

import type { Page } from "@playwright/test";

export type SessionRole = "support" | "admin";

/** Dans `build/e2e/` (vidé par `tool/e2e.ps1` à chaque passage, ignoré par git). */
const SESSIONS_DIR = path.join(process.cwd(), "build", "e2e", "sessions");

export function sessionFile(name: string): string {
  mkdirSync(SESSIONS_DIR, { recursive: true });
  return path.join(SESSIONS_DIR, `${name}.json`);
}

/** Enregistre la session de la page : les parcours suivants de ce rôle la reprennent. */
export async function saveSession(page: Page, role: SessionRole): Promise<void> {
  await page.context().storageState({ path: sessionFile(role) });
}
