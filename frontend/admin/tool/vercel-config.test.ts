// @vitest-environment node
// Réglages de Vercel (A11), écrits dans `vercel.json` : région Paris (DA11.3), seule la branche
// `main` est déployée (DA11.4), et aucune variable ni secret dans le fichier (ils sont saisis par
// Loick dans Vercel : ELECPAY_API_URL, ELECPAY_PROXY_SECRET).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { expect, it } from "vitest";

const text = readFileSync(new URL("../vercel.json", import.meta.url), "utf8");
const config = JSON.parse(text) as {
  regions: string[];
  git: { deploymentEnabled: Record<string, boolean> };
  ignoreCommand: string;
  env?: unknown;
  build?: unknown;
};

/** Un shell POSIX qui fonctionne (Linux de la CI ; sous Windows, `bash` peut être l'amorce de
 * WSL sans distribution : inutilisable). */
function posixShell(): string | null {
  for (const shell of ["bash", "sh"]) {
    try {
      execFileSync(shell, ["-c", "exit 0"], { stdio: "ignore" });
      return shell;
    } catch {
      // essayer le suivant
    }
  }
  return null;
}
const shell = posixShell();

it("fonctions du relais à Paris (cdg1), au plus près de ngrok et du PC ; une seule région (Hobby)", () => {
  expect(config.regions).toEqual(["cdg1"]);
});

it("seule la branche main est déployée : règle par branche, et construction annulée sinon", () => {
  expect(config.git.deploymentEnabled).toEqual({ "*": false, main: true });
  // Second garde-fou : Vercel ANNULE la construction quand cette commande réussit (code 0).
  expect(config.ignoreCommand).toBe('[ "$VERCEL_GIT_COMMIT_REF" != "main" ]');
});

it.skipIf(shell === null)(
  "la commande d’annulation : main construite, toute autre branche annulée",
  () => {
    const exitCode = (branch: string) => {
      try {
        execFileSync(shell!, ["-c", `VERCEL_GIT_COMMIT_REF='${branch}'; ${config.ignoreCommand}`], {
          stdio: "ignore",
        });
        return 0;
      } catch (error) {
        return (error as { status: number }).status;
      }
    };
    expect(exitCode("main")).toBe(1);
    expect(exitCode("a11")).toBe(0);
    expect(exitCode("csv-formules")).toBe(0);
  },
);

it("aucune variable ni secret dans le fichier (saisis par Loick dans Vercel)", () => {
  expect(config.env).toBeUndefined();
  expect(config.build).toBeUndefined();
  expect(text).not.toMatch(/ngrok|SECRET|ELECPAY_API_URL|Demo2026/i);
});
