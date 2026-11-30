import { describe, expect, it, vi } from "vitest";

import { createRefresher, refreshSession } from "./refresh";

describe("refreshSession : POST /auth/web/refresh", () => {
  it.each([
    [200, "refreshed"],
    [401, "expired"],
    [403, "expired"],
    [502, "unreachable"],
  ] as const)("statut %i → %s ; la réponse est lue jusqu'au bout", async (status, outcome) => {
    const response = new Response(JSON.stringify({ ok: true }), { status });
    const fetchFn = vi.fn(async (request: Request) => {
      expect(request.method).toBe("POST");
      expect(request.url).toBe("http://bo.test/api/v1/auth/web/refresh");
      expect(request.headers.get("X-CSRF-Token")).toBe("csrf-1");
      return response;
    });
    expect(await refreshSession(fetchFn, "http://bo.test", "csrf-1")).toBe(outcome);
    // Réponse consommée : le navigateur ne la garde pas ouverte (revue A10.1).
    expect(response.bodyUsed).toBe(true);
  });

  it("sans jeton anti-CSRF : aucune requête, session expirée ; relais injoignable : unreachable", async () => {
    const fetchFn = vi.fn();
    expect(await refreshSession(fetchFn, "http://bo.test", null)).toBe("expired");
    expect(fetchFn).not.toHaveBeenCalled();
    const failing = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await refreshSession(failing, "http://bo.test", "csrf-1")).toBe("unreachable");
  });
});

describe("createRefresher : un seul rafraîchissement à la fois", () => {
  it("des refus simultanés attendent le même rafraîchissement", async () => {
    const refresh = vi.fn(async () => "refreshed" as const);
    const refresher = createRefresher({ refresh, readCsrf: () => "csrf-1" });
    const outcomes = await Promise.all([refresher("csrf-1"), refresher("csrf-1")]);
    expect(outcomes).toEqual(["refreshed", "refreshed"]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("jeton anti-CSRF changé depuis la requête : un autre rafraîchissement a eu lieu, rien à refaire", async () => {
    const refresh = vi.fn(async () => "refreshed" as const);
    const refresher = createRefresher({ refresh, readCsrf: () => "csrf-2" });
    expect(await refresher("csrf-1")).toBe("refreshed");
    expect(refresh).not.toHaveBeenCalled();
  });
});
