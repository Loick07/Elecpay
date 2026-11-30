import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";

import { SessionGate } from "@/features/session/session-gate";
import { apiUrl, healthHandler, permissionsFor, teamMember } from "@/test/api";
import { STATS } from "@/test/stats";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";

import HomePage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

describe("page d’accueil de l’équipe", () => {
  it("est le tableau de bord (A9) : salue le membre, badge « Mode démo » lu dans /health", async () => {
    server.use(
      healthHandler(),
      http.get(apiUrl("/me"), () => HttpResponse.json(teamMember({ full_name: "Grâce Ngoma" }))),
      http.get(apiUrl("/me/2fa"), () =>
        HttpResponse.json({
          enabled: true,
          pending_setup: false,
          required: true,
          backup_codes_left: 10,
          enabled_at: "2026-11-20T10:00:00Z",
        }),
      ),
      http.get(apiUrl("/admin/permissions"), () => HttpResponse.json(permissionsFor("admin"))),
      http.get(apiUrl("/admin/stats"), () => HttpResponse.json(STATS)),
    );
    renderWithProviders(
      <SessionGate>
        <HomePage />
      </SessionGate>,
    );
    expect(await screen.findByText(/^Bonjour Grâce\./)).toBeVisible();
    expect(screen.getByRole("heading", { level: 1, name: "Tableau de bord" })).toBeVisible();
    expect(await screen.findByRole("heading", { name: "À surveiller" })).toBeVisible();
    // L'accueil provisoire a disparu.
    expect(screen.queryByText(/Le tableau de bord arrive à l’étape A9/)).toBeNull();
  });
});
