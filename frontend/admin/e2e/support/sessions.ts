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

import type { BrowserContext, Page } from "@playwright/test";

export type SessionRole = "support" | "admin" | "super_admin";

/** Dans `build/e2e/` (vidé par `tool/e2e.ps1` à chaque passage, ignoré par git). */
const SESSIONS_DIR = path.join(process.cwd(), "build", "e2e", "sessions");

export function sessionFile(name: string): string {
  mkdirSync(SESSIONS_DIR, { recursive: true });
  return path.join(SESSIONS_DIR, `${name}.json`);
}

/**
 * Attend que les pages soient au repos avant d'enregistrer : un renouvellement de session EN COURS
 * changerait le jeton de rafraîchissement juste après l'enregistrement, et le parcours suivant
 * présenterait un jeton déjà remplacé (session fermée par l'API : vu le 30/11/2026).
 */
/** Requêtes vers l'API en cours, par navigateur (suivies dès le début de chaque parcours). */
const pendingApi = new WeakMap<BrowserContext, Set<object>>();

/** Suit les requêtes vers l'API du navigateur (appelé par la fixture de `test.ts`). */
export function trackContextApi(context: BrowserContext): void {
  if (pendingApi.has(context)) return;
  const pending = new Set<object>();
  pendingApi.set(context, pending);
  context.on("request", (request) => {
    if (request.url().includes("/api/v1/")) pending.add(request);
  });
  context.on("requestfinished", (request) => pending.delete(request));
  context.on("requestfailed", (request) => pending.delete(request));
}

async function settle(context: BrowserContext): Promise<void> {
  const pending = pendingApi.get(context);
  const deadline = Date.now() + 10_000;
  while (pending && pending.size > 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/** Enregistre la session du navigateur : les parcours suivants de ce rôle la reprennent. */
export async function storeSession(context: BrowserContext, name: string): Promise<void> {
  await settle(context);
  await context.storageState({ path: sessionFile(name) });
}

/** Enregistre la session de la page : les parcours suivants de ce rôle la reprennent. */
export async function saveSession(page: Page, role: SessionRole): Promise<void> {
  await storeSession(page.context(), role);
}
