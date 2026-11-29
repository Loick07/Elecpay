import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import JournalPage from "@/app/(equipe)/(cadre)/journal/page";
import type { components } from "@/lib/api/schema";
import { apiUrl, healthHandler, shellHandlers, teamMember } from "@/test/api";
import { axeViolations } from "@/test/axe";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";

import { SessionGate } from "../session/session-gate";
import { AppShell } from "../shell/app-shell";
import { actorText, entityLink, stateLines } from "./journal-labels";

type Role = "support" | "admin" | "super_admin";
type Entry = components["schemas"]["JournalEntry"];

const navigation = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: navigation.replace, push: navigation.push }),
  usePathname: () => "/journal",
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

function entry(id: number, overrides: Partial<Entry> = {}): Entry {
  return {
    id,
    at: "2026-11-29T13:40:00Z",
    action: "bill.cancel",
    label: "a annulé une facture",
    domain: "bill",
    domain_label: "Factures",
    actor: { id: 2, full_name: "Christelle Mabiala", role: "admin" },
    entity_type: "bill",
    entity_id: 41,
    before: { status: "unpaid" },
    after: { status: "cancelled", reason: "Facture en double" },
    ip: "41.202.10.20",
    user_agent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0",
    ...overrides,
  };
}

function session(role: Role) {
  return [
    http.get(apiUrl("/me"), () => HttpResponse.json(teamMember({ role }))),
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
  ];
}

const asked: URL[] = [];

function journal(role: Role) {
  server.use(...session(role));
  server.use(
    http.get(apiUrl("/admin/audit-logs/domains"), () =>
      HttpResponse.json([
        { domain: "bill", label: "Factures", count: 12 },
        { domain: "team", label: "Équipe", count: 3 },
      ]),
    ),
    http.get(apiUrl("/admin/audit-logs"), ({ request }) => {
      asked.push(new URL(request.url));
      return HttpResponse.json({
        items: [
          entry(1),
          entry(2, {
            action: "payment.succeeded",
            label: "paiement confirmé par l'opérateur",
            domain: "payment",
            domain_label: "Paiements",
            actor: null,
            entity_type: "payment_transaction",
            entity_id: 173,
            before: null,
            after: { origin: "webhook" },
            ip: null,
            user_agent: null,
          }),
        ],
        total: 2,
        page: 1,
        size: 20,
      });
    }),
  );
}

function renderPage() {
  return renderWithProviders(
    <SessionGate>
      <AppShell>
        <JournalPage />
      </AppShell>
    </SessionGate>,
  );
}

beforeEach(() => {
  asked.length = 0;
  navigation.replace.mockReset();
  navigation.search = "";
  server.use(healthHandler());
});

describe("libellés", () => {
  it("auteur, états avant / après, cible", () => {
    expect(actorText(entry(1))).toEqual({ name: "Christelle Mabiala", role: "Admin" });
    expect(actorText(entry(1, { actor: null }))).toEqual({ name: "Système", role: null });
    expect(
      stateLines({ status: "cancelled", reason: "En double", is_active: false, amount: 17333 }),
    ).toEqual(["statut : cancelled", "motif : En double", "actif : non", "montant : 17333"]);
    expect(stateLines({ overdue: false, due_soon: true })).toEqual([
      "facture en retard : non",
      "échéance proche : oui",
    ]);
    expect(entityLink(entry(1, { entity_type: "alert_settings", entity_id: 1 }))?.text).toBe(
      "alertes automatiques",
    );
    expect(stateLines(null)).toBeNull();
    expect(stateLines({})).toBeNull();
    expect(entityLink(entry(1))).toEqual({ text: "facture n° 41", href: "/factures/41" });
    expect(entityLink(entry(1, { entity_type: "meter", entity_id: 7 }))).toEqual({
      text: "compteur n° 7",
      href: null,
    });
    expect(entityLink(entry(1, { entity_id: null }))).toBeNull();
  });
});

describe("journal d’activité (A10)", () => {
  it("lignes dépliables : avant / après, IP et navigateur ; aucune action de modification ; axe", async () => {
    journal("admin");
    const { container } = renderPage();
    const list = await screen.findByRole("list", { name: "Journal d’activité" });
    expect(screen.getByText(/Ce journal ne peut être ni modifié ni supprimé/)).toBeVisible();
    const line = within(list).getByRole("button", { name: /Christelle Mabiala/ });
    expect(line).toHaveAttribute("aria-expanded", "false");
    expect(within(list).getByText(/Paiement confirmé par l'opérateur/)).toBeVisible();
    expect(within(list).getByText("Système")).toBeVisible();
    const user = userEvent.setup();
    await user.click(line);
    expect(line).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("statut : unpaid")).toBeVisible();
    expect(screen.getByText(/statut : cancelled/)).toBeVisible();
    expect(screen.getByText(/Adresse IP 41\.202\.10\.20 · Windows · Chrome/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Ouvrir : facture n° 41" })).toHaveAttribute(
      "href",
      "/factures/41",
    );
    // Lecture seule : aucun bouton qui modifierait ou supprimerait une ligne, aucun export.
    expect(
      screen.queryByRole("button", { name: /^(supprimer|modifier|effacer|exporter)/i }),
    ).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("filtres dans l’adresse : type, auteur, période ; par action ou par auteur depuis une ligne", async () => {
    navigation.search = "domain=bill&actor=team&from=2026-11-01&to=2026-11-29";
    journal("admin");
    renderPage();
    const list = await screen.findByRole("list", { name: "Journal d’activité" });
    await waitFor(() => expect(asked.length).toBeGreaterThan(0));
    const query = asked[0]!.searchParams;
    expect([query.get("domain"), query.get("actor"), query.get("from"), query.get("to")]).toEqual([
      "bill",
      "team",
      "2026-11-01",
      "2026-11-29",
    ]);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Équipe (3)" }));
    expect(navigation.replace).toHaveBeenLastCalledWith(
      "/journal?domain=team&actor=team&from=2026-11-01&to=2026-11-29",
      { scroll: false },
    );
    await user.click(within(list).getByRole("button", { name: /Christelle Mabiala/ }));
    await user.click(screen.getByRole("button", { name: "Toutes les actions de ce type" }));
    expect(navigation.replace).toHaveBeenLastCalledWith(
      "/journal?domain=bill&actor=team&from=2026-11-01&to=2026-11-29&action=bill.cancel",
      { scroll: false },
    );
    await user.click(
      screen.getByRole("button", { name: "Toutes les actions de Christelle Mabiala" }),
    );
    expect(navigation.replace).toHaveBeenLastCalledWith(expect.stringContaining("actor_id=2"), {
      scroll: false,
    });
  });

  it("support : accès refusé (le journal est réservé aux admins)", async () => {
    journal("support");
    renderPage();
    expect(await screen.findByText("Accès refusé")).toBeVisible();
    expect(screen.queryByRole("list", { name: "Journal d’activité" })).toBeNull();
    expect(asked).toEqual([]);
  });
});
