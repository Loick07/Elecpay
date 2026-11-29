// @vitest-environment node
// « Aucun bouton “Marquer comme payée” » (PLAN.md, A5 ; règle métier : seul l'opérateur fait passer un
// paiement à « réussie »). Troisième preuve, après le test de composant et le parcours de bout en
// bout : une recherche dans le CONTRAT et dans le CODE SOURCE.
// - le contrat n'a aucune route d'écriture qui marquerait, forcerait ou validerait un paiement, et
//   les seules écritures sur une transaction sont la relance de la vérification et les litiges ;
// - le code n'écrit vers aucune autre route de ce genre ;
// - le texte « Marquer comme payée » n'apparaît que pour dire qu'il n'existe pas.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CONTRACT = join(ROOT, "..", "..", "backend", "openapi.json");
const SUSPICIOUS = /mark|force|succe|paid|payee|valid/i;
const TRANSACTION_WRITES = [
  "/api/v1/admin/transactions/{transaction_id}/disputes",
  "/api/v1/admin/transactions/{transaction_id}/disputes/{dispute_id}/close",
  "/api/v1/admin/transactions/{transaction_id}/recheck",
];

function sourceFiles(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const contract = JSON.parse(readFileSync(CONTRACT, "utf8")) as {
  paths: Record<string, Record<string, unknown>>;
};
const writes = Object.entries(contract.paths).flatMap(([path, methods]) =>
  Object.keys(methods)
    .filter((method) => method !== "get")
    .map((method) => ({ method, path })),
);

it("contrat : aucune route d’écriture qui marquerait un paiement ; transactions : relance et litiges seulement", () => {
  expect(writes.length).toBeGreaterThan(20);
  expect(
    writes.filter(({ path }) => /payments?|transactions?/.test(path) && SUSPICIOUS.test(path)),
  ).toEqual([]);
  expect(
    writes
      .filter(({ path }) => path.startsWith("/api/v1/admin/transactions"))
      .map(({ path }) => path)
      .sort(),
  ).toEqual(TRANSACTION_WRITES);
});

it("code : aucune écriture vers une route de ce genre ; le texte n’apparaît que pour dire qu’il n’existe pas", () => {
  const calls: string[] = [];
  const mentions: string[] = [];
  for (const file of sourceFiles(join(ROOT, "src"))) {
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(/api\.(POST|PUT|PATCH|DELETE)\(\s*"([^"]+)"/g)) {
      calls.push(match[2]!);
    }
    text.split("\n").forEach((line, index) => {
      if (/marquer comme pay/i.test(line) && !/aucun|n[’']existe|pas de bouton/i.test(line)) {
        mentions.push(`${file}:${index + 1}`);
      }
    });
  }
  expect(calls.length).toBeGreaterThan(10);
  expect(calls.filter((path) => SUSPICIOUS.test(path) && /payment|transaction/.test(path))).toEqual(
    [],
  );
  expect(calls.filter((path) => path.includes("/transactions")).sort()).toEqual(TRANSACTION_WRITES);
  expect(mentions).toEqual([]);
});
