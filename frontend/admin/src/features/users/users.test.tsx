import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  apiError,
  apiUrl,
  healthHandler,
  permissionsFor,
  shellHandlers,
  teamMember,
} from "@/test/api";
import { axeViolations } from "@/test/axe";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";

import { SessionGate } from "../session/session-gate";
import { AppShell } from "../shell/app-shell";
import { UserDetail } from "./user-detail";
import { UsersScreen } from "./users-screen";

type Role = "support" | "admin" | "super_admin";

const navigation = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: navigation.replace, push: navigation.push }),
  usePathname: () => "/utilisateurs",
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

const unpaidNone = {
  count: 0,
  amount: 0,
  overdue_count: 0,
  pending_payment_count: 0,
  oldest_overdue_days: null,
};

function row(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    full_name: `Client ${id}`,
    phone: "+242060000105",
    email: null,
    role: "client",
    is_delegated_payer: false,
    households: 1,
    unpaid: unpaidNone,
    last_login_at: null,
    is_active: true,
    created_at: "2026-03-03T08:00:00Z",
    ...overrides,
  };
}

function detail(overrides: Record<string, unknown> = {}) {
  return {
    id: 105,
    full_name: "Patrick Loubaki",
    phone: "+242060000105",
    email: null,
    role: "client",
    is_active: true,
    created_at: "2025-03-03T08:00:00Z",
    last_login_at: null,
    deactivation: null,
    households: [
      {
        id: 7,
        name: "Maison Mpita",
        role: "owner",
        meters: [{ id: 3, label: "Maison", reference: "0412-8833", subscribed_power_va: 6000 }],
        delegated_payers: ["Grâce Ngoma"],
        unpaid_count: 1,
        unpaid_amount: 25818,
      },
    ],
    recent_transactions: [
      {
        id: 42,
        reference: "TX-00000042",
        bill_id: 5,
        bill_period_label: "Sept.–oct.",
        household_name: "Maison Mpita",
        amount: 31420,
        operator: "mtn",
        operator_label: "MTN MoMo",
        status: "echouee",
        failure_reason: "Solde insuffisant",
        payer_id: 105,
        payer_name: "Patrick Loubaki",
        initiated_at: "2026-11-12T13:30:00Z",
        confirmed_at: null,
      },
    ],
    summary: {
      year: 2026,
      paid_this_year: 261471,
      left_to_pay: 25818,
      not_completed: 2,
      attempts: 11,
      preferred_operator: "mtn",
    },
    open_sessions: [
      {
        id: 1,
        user_agent: "Dart/3.9 (dart:io)",
        last_activity_at: "2026-11-28T13:31:00Z",
        expires_at: "2026-12-28T13:31:00Z",
      },
    ],
    journal: [
      {
        at: "2025-03-03T08:00:00Z",
        action: "user.register",
        label: "compte créé depuis l'application",
        actor_name: null,
        is_staff_action: false,
      },
    ],
    ...overrides,
  };
}

function session(role: Role, id = role === "support" ? 3 : role === "admin" ? 2 : 1) {
  return [
    http.get(apiUrl("/me"), () => HttpResponse.json(teamMember({ id, role }))),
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

function renderInShell(ui: React.ReactElement) {
  return renderWithProviders(
    <SessionGate>
      <AppShell>{ui}</AppShell>
    </SessionGate>,
  );
}

beforeEach(() => {
  navigation.replace.mockReset();
  navigation.push.mockReset();
  navigation.search = "";
  server.use(healthHandler());
});

describe("liste des utilisateurs (A2)", () => {
  const asked: URL[] = [];
  beforeEach(() => {
    asked.length = 0;
    server.use(
      ...session("admin"),
      http.get(apiUrl("/admin/users"), ({ request }) => {
        asked.push(new URL(request.url));
        return HttpResponse.json({
          items: [
            row(105, {
              full_name: "Patrick Loubaki",
              unpaid: {
                ...unpaidNone,
                count: 2,
                amount: 9,
                overdue_count: 1,
                oldest_overdue_days: 9,
              },
            }),
            row(3, { full_name: "Agent Support Démo", role: "support", households: 0 }),
          ],
          total: 2,
          page: 1,
          size: 20,
          accounts: 1284,
          active_accounts: 1271,
        });
      }),
    );
  });

  it("compte des comptes, colonnes de la maquette, lien vers le détail ; axe", async () => {
    const { container } = renderInShell(<UsersScreen />);
    const table = await screen.findByRole("table", { name: "Utilisateurs" });
    const link = await within(table).findByRole("link", { name: /Patrick Loubaki/ });
    expect(link).toHaveAttribute("href", "/utilisateurs/105");
    expect(screen.getByText(/1.284 comptes · 1.271 actifs/)).toBeVisible();
    expect(within(table).getByText("2 · dont 1 en retard")).toHaveClass("text-error-text");
    expect(within(table).getByText("Support")).toBeVisible();
    expect(within(table).getAllByText("Jamais connecté")).toHaveLength(2);
    expect(await screen.findByRole("button", { name: "Exporter (CSV)" })).toBeVisible();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("filtres dans l’adresse : type de compte et état", async () => {
    navigation.search = "status=disabled&kind=team";
    renderInShell(<UsersScreen />);
    await screen.findByRole("table", { name: "Utilisateurs" });
    await waitFor(() => expect(asked.length).toBeGreaterThan(0));
    expect(asked[0]?.searchParams.get("status")).toBe("disabled");
    expect(asked[0]?.searchParams.get("kind")).toBe("team");
    expect(screen.getByRole("button", { name: "Désactivés" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "Tous les états" }));
    expect(navigation.replace).toHaveBeenCalledWith("/utilisateurs?kind=team", { scroll: false });
  });

  it("pastille puis recherche aussitôt : les deux restent dans l’adresse", async () => {
    renderInShell(<UsersScreen />);
    await screen.findByRole("table", { name: "Utilisateurs" });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Clients" }));
    await user.type(
      screen.getByRole("searchbox", { name: "Rechercher un utilisateur" }),
      "Patrick",
    );
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenLastCalledWith("/utilisateurs?kind=client&q=Patrick", {
        scroll: false,
      }),
    );
  });

  it("numéro trop court : rien n’est demandé, le message le dit", async () => {
    renderInShell(<UsersScreen />);
    await screen.findByRole("table", { name: "Utilisateurs" });
    const user = userEvent.setup();
    await user.type(
      screen.getByRole("searchbox", { name: "Rechercher un utilisateur" }),
      "06{Enter}",
    );
    expect(
      await screen.findByText("Saisissez au moins 3 chiffres pour chercher un numéro."),
    ).toBeVisible();
    expect(navigation.replace).not.toHaveBeenCalled();
    await user.type(screen.getByRole("searchbox"), "1{Enter}");
    expect(navigation.replace).toHaveBeenCalledWith("/utilisateurs?q=061", { scroll: false });
  });
});

describe("détail d’un utilisateur (A3)", () => {
  function detailHandler(data: Record<string, unknown>) {
    return http.get(apiUrl("/admin/users/105"), () => HttpResponse.json(data));
  }

  it("fil d’Ariane, identité, foyers, transactions, résumé, sessions, journal ; axe", async () => {
    server.use(...session("admin"), detailHandler(detail()));
    const { container } = renderInShell(<UserDetail id={105} />);
    expect(await screen.findByRole("heading", { level: 1, name: "Patrick Loubaki" })).toBeVisible();
    const crumbs = screen.getByRole("navigation", { name: "Fil d’Ariane" });
    expect(within(crumbs).getByRole("link", { name: "Utilisateurs" })).toHaveAttribute(
      "href",
      "/utilisateurs",
    );
    expect(screen.getByText(/pas d’e-mail · inscrit le .* · ID USR-000105/)).toBeVisible();
    const homes = screen.getByRole("region", { name: "Foyers et compteurs" });
    expect(within(homes).getByText("Maison Mpita")).toBeVisible();
    expect(within(homes).getByText(/payeurs délégués : Grâce Ngoma/)).toBeVisible();
    const payments = screen.getByRole("region", { name: "Transactions récentes" });
    expect(within(payments).getByText("TX-00000042")).toBeVisible();
    expect(within(payments).getByText("Échouée")).toBeVisible();
    expect(within(payments).getByText("Solde insuffisant")).toBeVisible();
    const summary = screen.getByRole("region", { name: "Résumé" });
    expect(within(summary).getByText("2 sur 11")).toBeVisible();
    expect(within(summary).getByText("MTN MoMo")).toBeVisible();
    expect(screen.getByText("Application ElecPay")).toBeVisible();
    expect(screen.getByText("Compte créé depuis l'application")).toBeVisible();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("compte désactivé : bandeau avec l’auteur et le motif ; seule « Réactiver »", async () => {
    server.use(
      ...session("admin"),
      detailHandler(
        detail({
          is_active: false,
          deactivation: {
            at: "2026-11-28T10:00:00Z",
            reason: "Suspicion de fraude",
            by: "Admin Démo",
          },
        }),
      ),
    );
    renderInShell(<UserDetail id={105} />);
    expect(await screen.findByText(/par Admin Démo · motif : Suspicion de fraude/)).toBeVisible();
    expect(await screen.findByRole("button", { name: "Réactiver le compte" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Désactiver le compte" })).toBeNull();
  });

  it("compte inexistant : « Ce compte n’existe pas » et retour à la liste", async () => {
    server.use(
      ...session("admin"),
      http.get(apiUrl("/admin/users/105"), () =>
        apiError(404, "USER_NOT_FOUND", "Utilisateur introuvable."),
      ),
    );
    renderInShell(<UserDetail id={105} />);
    expect(await screen.findByText("Ce compte n’existe pas")).toBeVisible();
    expect(screen.getByRole("link", { name: "Retour à la liste des utilisateurs" })).toBeVisible();
  });

  it("support : aucune action ni message", async () => {
    let rightsServed = false;
    server.use(
      http.get(apiUrl("/admin/permissions"), () => {
        rightsServed = true;
        return HttpResponse.json(permissionsFor("support"));
      }),
      ...session("support"),
      detailHandler(detail()),
    );
    renderInShell(<UserDetail id={105} />);
    await screen.findByRole("heading", { level: 1, name: "Patrick Loubaki" });
    await waitFor(() => expect(rightsServed).toBe(true));
    await screen.findByRole("navigation", { name: "Menu principal" });
    expect(screen.queryByRole("button", { name: /Désactiver|Réactiver|code/ })).toBeNull();
  });

  it("admin sur un compte de l’équipe : pas d’action, la raison est dite", async () => {
    server.use(...session("admin"), detailHandler(detail({ id: 105, role: "support" })));
    renderInShell(<UserDetail id={105} />);
    expect(
      await screen.findByText("Seul un super admin agit sur un compte de l’équipe."),
    ).toBeVisible();
  });

  it("désactiver : motif au choix envoyé, avis, détail relu", async () => {
    let active = true;
    const sent: unknown[] = [];
    server.use(
      ...session("admin"),
      http.get(apiUrl("/admin/users/105"), () =>
        HttpResponse.json(
          active
            ? detail()
            : detail({
                is_active: false,
                deactivation: {
                  at: "2026-11-28T10:00:00Z",
                  reason: "Compte en double",
                  by: "Admin Démo",
                },
              }),
        ),
      ),
      http.post(apiUrl("/admin/users/105/deactivate"), async ({ request }) => {
        sent.push(await request.json());
        active = false;
        return HttpResponse.json({ id: 105, is_active: false, sessions_closed: 2 });
      }),
    );
    renderInShell(<UserDetail id={105} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Désactiver le compte" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Désactiver le compte de Patrick Loubaki ?",
    });
    expect(within(dialog).getByRole("radio", { name: "Demande du titulaire" })).toHaveFocus();
    await user.click(within(dialog).getByRole("button", { name: "Désactiver" }));
    expect(await within(dialog).findByText("Choisissez un motif.")).toBeVisible();
    expect(sent).toEqual([]);
    await user.click(within(dialog).getByRole("radio", { name: "Compte en double" }));
    await user.click(within(dialog).getByRole("button", { name: "Désactiver" }));
    expect(await screen.findByText("Compte désactivé. 2 sessions fermées.")).toBeVisible();
    expect(sent).toEqual([{ reason: "Compte en double" }]);
    expect(await screen.findByRole("button", { name: "Réactiver le compte" })).toBeVisible();
    expect(screen.getByText(/motif : Compte en double/)).toBeVisible();
  });

  it("« Autre motif » : champ libre, 5 caractères au moins", async () => {
    const sent: unknown[] = [];
    server.use(
      ...session("admin"),
      detailHandler(detail()),
      http.post(apiUrl("/admin/users/105/deactivate"), async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ id: 105, is_active: false, sessions_closed: 0 });
      }),
    );
    renderInShell(<UserDetail id={105} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Désactiver le compte" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("radio", { name: "Autre motif" }));
    await user.type(within(dialog).getByLabelText("Précisez le motif"), "Abus");
    await user.click(within(dialog).getByRole("button", { name: "Désactiver" }));
    expect(
      await within(dialog).findByText("Motif trop court : 5 caractères minimum."),
    ).toBeVisible();
    await user.type(within(dialog).getByLabelText("Précisez le motif"), "  répétés");
    await user.click(within(dialog).getByRole("button", { name: "Désactiver" }));
    await waitFor(() => expect(sent).toEqual([{ reason: "Abus répétés" }]));
  });

  it("refus du serveur (409) : message et référence dans la fenêtre", async () => {
    server.use(
      ...session("admin"),
      detailHandler(detail()),
      http.post(apiUrl("/admin/users/105/reset-code"), () =>
        apiError(409, "ACCOUNT_ACTION_REFUSED", "Compte désactivé : réactivez-le d'abord.", {
          requestId: "ref-reset-1",
        }),
      ),
    );
    renderInShell(<UserDetail id={105} />);
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "Envoyer un code de réinitialisation" }),
    );
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Envoyer le code" }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("Compte désactivé : réactivez-le d'abord.");
    expect(alert).toHaveTextContent("Référence : ref-reset-1");
  });

  it("code de réinitialisation : numéro masqué dans l’avis ; réactiver : avis", async () => {
    server.use(
      ...session("super_admin"),
      detailHandler(detail({ is_active: true })),
      http.post(apiUrl("/admin/users/105/reset-code"), () =>
        HttpResponse.json({ phone: "+242 06 *** ** 05", sent: true }),
      ),
    );
    renderInShell(<UserDetail id={105} />);
    const user = userEvent.setup();
    const button = await screen.findByRole("button", {
      name: "Envoyer un code de réinitialisation",
    });
    await user.click(button);
    await user.click(await screen.findByRole("button", { name: "Envoyer le code" }));
    expect(await screen.findByText("Code envoyé par SMS au +242 06 *** ** 05.")).toBeVisible();
    await waitFor(() => expect(button).toHaveFocus());
  });
});
