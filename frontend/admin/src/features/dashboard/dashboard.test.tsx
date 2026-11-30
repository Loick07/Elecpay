import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiError, apiUrl, healthHandler, shellHandlers, teamMember } from "@/test/api";
import { axeViolations } from "@/test/axe";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";
import { STATS } from "@/test/stats";

import { SessionGate } from "../session/session-gate";
import { AppShell } from "../shell/app-shell";
import { changeText, collectionsSummary, pointsText, watchTarget } from "./dashboard-labels";
import { DashboardScreen } from "./dashboard-screen";

type Role = "support" | "admin" | "super_admin";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

const plain = (text: string | null | undefined) => text?.replace(/\s/g, " ");

function session(role: Role) {
  server.use(
    http.get(apiUrl("/me"), () =>
      HttpResponse.json(teamMember({ role, full_name: "Christelle Mabiala" })),
    ),
    http.get(apiUrl("/me/2fa"), () =>
      HttpResponse.json({
        enabled: true,
        pending_setup: false,
        required: role !== "support",
        backup_codes_left: 10,
        enabled_at: null,
      }),
    ),
    ...shellHandlers(role),
  );
}

function renderInShell() {
  return renderWithProviders(
    <SessionGate>
      <AppShell>
        <DashboardScreen />
      </AppShell>
    </SessionGate>,
  );
}

beforeEach(() => {
  server.use(healthHandler());
});

describe("libellés", () => {
  it("chaque point « À surveiller » ouvre le bon écran", () => {
    expect(STATS.watchlist.map((item) => watchTarget(item))).toEqual([
      { href: "/transactions/4815", action: "Vérifier" },
      { href: "/utilisateurs/391", action: "Voir le client" },
      { href: "/compteurs?compteur=7", action: "Examiner" },
      { href: "/factures?status=overdue", action: "Lister" },
      { href: "/compteurs?compteur=3", action: "Examiner" },
      { href: "/utilisateurs/105", action: "Voir le client" },
    ]);
    expect(watchTarget({ kind: "stuck_payment", entity_type: null, entity_id: null }).href).toBe(
      "/transactions?status=en_attente",
    );
  });

  it("variations et résumé du graphique", () => {
    expect(plain(changeText(8.04))).toBe("+8 %");
    expect(plain(changeText(-3.4))).toBe(`${String.fromCharCode(0x2212)}3 %`);
    expect(plain(pointsText(-0.42))).toBe(`${String.fromCharCode(0x2212)}0,4 point`);
    expect(plain(pointsText(1.5))).toBe("+1,5 point");
    expect(plain(pointsText(2))).toBe("+2 points");
    expect(plain(collectionsSummary(STATS.collections_30_days.days, 640000, 22))).toBe(
      "Encaissements des 30 derniers jours : 640 000 FCFA, 22 paiements ; meilleur jour : 22 nov. (640 000 FCFA).",
    );
  });
});

describe("tableau de bord (A1)", () => {
  it("indicateurs qui ouvrent leur liste, graphiques avec leur équivalent en texte, à surveiller ; axe", async () => {
    session("admin");
    server.use(http.get(apiUrl("/admin/stats"), () => HttpResponse.json(STATS)));
    const { container } = renderInShell();
    // Premier rendu (session, droits, Recharts) : plus long que le délai par défaut sous charge.
    const kpis = await screen.findByRole("region", { name: "Indicateurs" }, { timeout: 5000 });
    expect(within(kpis).getByRole("link", { name: /Encaissé en novembre/ })).toHaveAttribute(
      "href",
      "/transactions?status=reussie",
    );
    expect(
      plain(within(kpis).getByRole("link", { name: /Factures impayées/ }).textContent),
    ).toContain("dont 37 en retard · 6 133 500 FCFA");
    expect(plain(within(kpis).getByRole("link", { name: /non aboutis/ }).textContent)).toContain(
      `3,2 %${String.fromCharCode(0x2212)}0,4 point vs la semaine précédente`,
    );
    expect(within(kpis).getByRole("link", { name: /Transactions en attente/ })).toHaveAttribute(
      "href",
      "/transactions?status=en_attente",
    );

    // Graphiques : un résumé lu par les lecteurs d'écran, et les valeurs en texte.
    const chart = screen.getByRole("img", { name: /^Encaissements des 30 derniers jours : / });
    expect(plain(chart.getAttribute("aria-label"))).toContain("meilleur jour : 22 nov.");
    const days = screen.getByRole("table", { name: /jour par jour/ });
    expect(within(days).getAllByRole("row")).toHaveLength(31);
    const statuses = screen.getByRole("img", { name: /^1\s380 factures : / });
    expect(plain(statuses.getAttribute("aria-label"))).toBe(
      "1 380 factures : 1 163 payée, 177 à payer, 37 en retard, 3 annulée",
    );
    expect(screen.getByRole("link", { name: /En retard/ })).toHaveAttribute(
      "href",
      "/factures?status=overdue",
    );

    // À surveiller : chaque point mène au bon écran.
    const watch = screen.getByRole("region", { name: "À surveiller" });
    expect(
      within(watch).getByRole("link", { name: /Paiement en attente depuis 14 min/ }),
    ).toHaveAttribute("href", "/transactions/4815");
    expect(within(watch).getByRole("link", { name: /3 relevés anormaux/ })).toHaveAttribute(
      "href",
      "/compteurs?compteur=7",
    );
    expect(within(watch).getAllByRole("link")).toHaveLength(6);

    const activity = screen.getByRole("region", { name: "Activité récente de l’équipe" });
    expect(within(activity).getByText("Christelle Mabiala")).toBeVisible();
    expect(within(activity).getByText(/\(Super admin\)/)).toBeVisible();
    expect(within(activity).getByRole("link", { name: "Journal complet" })).toHaveAttribute(
      "href",
      "/journal",
    );
    expect(screen.getByText(/Données simulées \(mode démo\)/)).toBeVisible();
    expect(
      screen.getByText(/^Bonjour Christelle\. .* Novembre 2026 \(mois en cours\)$/),
    ).toBeVisible();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("support : pas de lien vers le journal (réservé aux admins) ; rien à surveiller", async () => {
    session("support");
    server.use(
      http.get(apiUrl("/admin/stats"), () =>
        HttpResponse.json({ ...STATS, watchlist: [], team_activity: [] }),
      ),
    );
    renderInShell();
    expect(
      await screen.findByText("Rien à surveiller pour l’instant.", {}, { timeout: 5000 }),
    ).toBeVisible();
    expect(screen.getByText("Aucune action de l’équipe pour l’instant.")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Journal complet" })).toBeNull();
  });

  it("API injoignable : message, référence et « Réessayer »", async () => {
    session("admin");
    let calls = 0;
    server.use(
      http.get(apiUrl("/admin/stats"), () => {
        calls += 1;
        return calls === 1
          ? apiError(500, "INTERNAL_ERROR", "Erreur interne du serveur.", {
              requestId: "ref-stats-1",
            })
          : HttpResponse.json(STATS);
      }),
    );
    renderInShell();
    expect(await screen.findByText(/ref-stats-1/)).toBeVisible();
    await userEvent.setup().click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("region", { name: "Indicateurs" })).toBeVisible();
  });
});
