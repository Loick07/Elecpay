import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { components } from "@/lib/api/schema";
import { apiError, apiUrl, healthHandler, shellHandlers, teamMember } from "@/test/api";
import { axeViolations } from "@/test/axe";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";

import { SessionGate } from "../session/session-gate";
import { AppShell } from "../shell/app-shell";
import { parseScaled, scaledText, tariffState, twoFactorText } from "./settings-labels";
import { SettingsScreen } from "./settings-screen";
import { checkDraft, validityText } from "./tariffs-tab";

type Role = "support" | "admin" | "super_admin";
type Member = components["schemas"]["TeamMember"];
type Tariff = components["schemas"]["TariffRow"];

const navigation = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: navigation.replace, push: navigation.push }),
  usePathname: () => "/parametres",
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

const plain = (text: string | null | undefined) => text?.replace(/\s/g, " ");

function member(id: number, overrides: Partial<Member> = {}): Member {
  return {
    id,
    full_name: "Agent Support Démo",
    phone: "+242060000003",
    email: null,
    role: "support",
    is_active: true,
    invited_at: "2026-11-01T08:00:00Z",
    last_login_at: "2026-11-29T10:00:00Z",
    invitation_pending: false,
    two_factor: "disabled",
    ...overrides,
  };
}

function tariff(id: number, overrides: Partial<Tariff> = {}): Tariff {
  return {
    id,
    code: "BT_DOMESTIQUE",
    label: "Basse tension domestique",
    price_per_kwh_milli: 49080,
    fixed_fee_per_month: 2550,
    vat_rate_bp: 1800,
    additional_tax_rate_bp: 500,
    audiovisual_fee: 1000,
    stamp_fee: 0,
    valid_from: "2026-01-01",
    valid_to: null,
    is_assumption: true,
    source_note: "Une vraie facture E²C",
    in_force: true,
    bills: 1380,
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

const sent: { path: string; body: unknown }[] = [];
let team: Member[] = [];

function settings(role: Role) {
  server.use(...session(role));
  server.use(
    http.get(apiUrl("/admin/team"), () => HttpResponse.json(team)),
    http.get(apiUrl("/admin/tariffs"), () =>
      HttpResponse.json([
        tariff(2),
        tariff(1, {
          valid_from: "2025-01-01",
          valid_to: "2026-01-01",
          in_force: false,
          bills: 12,
        }),
      ]),
    ),
    http.get(apiUrl("/admin/integrations"), () =>
      HttpResponse.json({
        environment: "development",
        demo_mode: true,
        integrations: [
          { key: "mtn_momo", label: "MTN MoMo", mode: "simulated", detail: "Paiements simulés." },
          { key: "push", label: "Notifications push", mode: "phase_2", detail: "Phase 2." },
        ],
        webhook_secret_configured: true,
        receipt_verify_url_is_https: false,
      }),
    ),
    http.post(apiUrl("/admin/team/invite"), async ({ request }) => {
      const body = (await request.json()) as Record<string, string>;
      sent.push({ path: "invite", body });
      const invited = member(9, {
        full_name: body.full_name!,
        phone: body.phone!,
        invitation_pending: true,
        last_login_at: null,
      });
      team = [...team, invited];
      return HttpResponse.json(
        { member: invited, sms_sent_to: "+242 06 *** ** 99" },
        { status: 201 },
      );
    }),
    http.put(apiUrl("/admin/team/:id/role"), async ({ params, request }) => {
      const body = (await request.json()) as { role: Member["role"] };
      sent.push({ path: `role ${params.id as string}`, body });
      team = team.map((one) => (one.id === Number(params.id) ? { ...one, role: body.role } : one));
      return HttpResponse.json(team.find((one) => one.id === Number(params.id)));
    }),
    http.post(apiUrl("/admin/team/:id/2fa/reset"), async ({ params, request }) => {
      sent.push({ path: `reset ${params.id as string}`, body: await request.json() });
      team = team.map((one) =>
        one.id === Number(params.id) ? { ...one, two_factor: "disabled" } : one,
      );
      return HttpResponse.json(team.find((one) => one.id === Number(params.id)));
    }),
    http.post(apiUrl("/admin/tariffs"), async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      sent.push({ path: "tariff", body });
      return HttpResponse.json(
        [
          tariff(3, {
            valid_from: body.valid_from as string,
            in_force: false,
            bills: 0,
            price_per_kwh_milli: body.price_per_kwh_milli as number,
          }),
          tariff(2, { valid_to: body.valid_from as string }),
        ],
        { status: 201 },
      );
    }),
  );
}

function renderInShell() {
  return renderWithProviders(
    <SessionGate>
      <AppShell>
        <SettingsScreen />
      </AppShell>
    </SessionGate>,
  );
}

beforeEach(() => {
  sent.length = 0;
  team = [
    member(1, {
      full_name: "Superviseur Démo",
      phone: "+242060000001",
      role: "super_admin",
      two_factor: "enabled",
    }),
    member(2, {
      full_name: "Admin Démo",
      phone: "+242060000002",
      role: "admin",
      two_factor: "enabled",
    }),
    member(3),
  ];
  navigation.replace.mockReset();
  navigation.search = "";
  server.use(healthHandler());
});

describe("libellés", () => {
  it("saisies converties en entiers sans nombre à virgule", () => {
    expect(parseScaled("49,08", 3)).toBe(49080);
    expect(parseScaled(" 49.085 ", 3)).toBe(49085);
    expect(parseScaled("18", 2)).toBe(1800);
    expect(parseScaled("2 550", 0)).toBe(2550);
    expect(parseScaled("1,2345", 3)).toBeNull();
    expect(parseScaled("-5", 0)).toBeNull();
    expect(parseScaled("abc", 3)).toBeNull();
    expect(scaledText(49080, 3)).toBe("49,08");
    expect(scaledText(1800, 2)).toBe("18");
    expect(scaledText(1850, 2)).toBe("18,5");
  });

  it("double authentification, statut et validité d’un tarif", () => {
    expect(twoFactorText({ two_factor: "enabled", role: "admin" }).text).toBe("Activée");
    expect(twoFactorText({ two_factor: "disabled", role: "support" }).text).toBe(
      "Facultative · non activée",
    );
    expect(twoFactorText({ two_factor: "disabled", role: "admin" }).text).toBe(
      "À activer à la prochaine connexion",
    );
    expect(tariffState({ in_force: false, valid_from: "2027-01-01" }, "2026-11-30")).toBe(
      "upcoming",
    );
    expect(tariffState({ in_force: false, valid_from: "2025-01-01" }, "2026-11-30")).toBe("closed");
    expect(plain(validityText({ valid_from: "2026-01-01", valid_to: null }))).toBe(
      "depuis le 1er janv. 2026",
    );
    expect(plain(validityText({ valid_from: "2025-01-01", valid_to: "2026-01-01" }))).toBe(
      "1er janv. 2025 – 31 déc. 2025",
    );
  });

  it("nouveau tarif : saisie vérifiée comme le backend", () => {
    const draft = {
      code: "BT_DOMESTIQUE",
      label: "Basse tension domestique",
      price: "51,2",
      fee: "2600",
      vat: "18",
      additional: "5",
      audiovisual: "1000",
      stamp: "0",
      validFrom: "2027-01-01",
      assumption: false,
      note: "Arrêté tarifaire du 01/01/2027",
    };
    expect(checkDraft(draft, "2026-12-01")).toEqual({
      body: {
        code: "BT_DOMESTIQUE",
        label: "Basse tension domestique",
        price_per_kwh_milli: 51200,
        fixed_fee_per_month: 2600,
        vat_rate_bp: 1800,
        additional_tax_rate_bp: 500,
        audiovisual_fee: 1000,
        stamp_fee: 0,
        valid_from: "2027-01-01",
        is_assumption: false,
        source_note: "Arrêté tarifaire du 01/01/2027",
      },
    });
    const refused = checkDraft(
      { ...draft, price: "0", vat: "120", validFrom: "2026-11-30", note: "" },
      "2026-12-01",
    );
    expect("errors" in refused && Object.keys(refused.errors).sort()).toEqual([
      "note",
      "price",
      "validFrom",
      "vat",
    ]);
  });
});

describe("paramètres et rôles (A11)", () => {
  it("support : seulement Permissions et Tarifs ; « Jamais » pour marquer un paiement ; axe", async () => {
    settings("support");
    const { container } = renderInShell();
    const tabs = await screen.findByRole("tablist", { name: "Sections" });
    await waitFor(() =>
      expect(
        within(tabs)
          .getAllByRole("tab")
          .map((tab) => tab.textContent),
      ).toEqual(["Permissions", "Tarifs"]),
    );
    const matrix = await screen.findByRole("table", { name: "Permissions par rôle" });
    const never = within(matrix).getByRole("row", {
      name: /Marquer une transaction comme réussie/,
    });
    expect(within(never).getAllByText("Jamais")).toHaveLength(3);
    // La matrice défile sur un petit écran : sa zone est atteignable au clavier (revue A10.1).
    expect(screen.getByRole("region", { name: "Ce que chaque rôle peut faire" })).toHaveAttribute(
      "tabindex",
      "0",
    );
    expect(screen.getByText(/Votre rôle : Support/)).toBeVisible();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("admin : équipe sans action (super admin seulement), intégrations sans secret", async () => {
    navigation.search = "onglet=equipe";
    team = [
      ...team,
      member(9, { full_name: "Nouveau Membre", invitation_pending: true, last_login_at: null }),
    ];
    settings("admin");
    const { container } = renderInShell();
    const table = await screen.findByRole("table", { name: "Équipe" });
    expect(await within(table).findByText("Invitation en attente")).toBeVisible();
    expect(within(table).getByText("(vous)")).toBeVisible();
    expect(within(table).getAllByText("Activée")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Inviter un membre" })).toBeNull();
    expect(within(table).queryByRole("button")).toBeNull();
    expect(
      screen.getByText("Inviter un membre et changer un rôle : super admin seulement."),
    ).toBeVisible();
    expect(await axeViolations(container)).toEqual([]);

    await userEvent.setup().click(screen.getByRole("tab", { name: "Intégrations" }));
    expect(navigation.replace).toHaveBeenLastCalledWith("/parametres?onglet=integrations", {
      scroll: false,
    });
  });

  it("super admin : inviter un membre (saisie vérifiée), puis il apparaît « Invitation en attente »", async () => {
    navigation.search = "onglet=equipe";
    settings("super_admin");
    renderInShell();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Inviter un membre" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Inviter un membre de l’équipe",
    });
    expect(within(dialog).getByLabelText("Nom complet")).toHaveFocus();
    await user.click(within(dialog).getByRole("button", { name: "Inviter" }));
    expect(await within(dialog).findByText("Choisissez un rôle.")).toBeVisible();
    expect(sent).toEqual([]);
    await user.type(within(dialog).getByLabelText("Nom complet"), "Membre Essai");
    await user.type(within(dialog).getByLabelText("Numéro de téléphone"), "06 000 09 99");
    await user.click(within(dialog).getByLabelText("Support"));
    await user.click(within(dialog).getByRole("button", { name: "Inviter" }));
    expect(await screen.findByText(/^Invitation envoyée : code par SMS au /)).toBeVisible();
    expect(sent[0]).toEqual({
      path: "invite",
      body: { full_name: "Membre Essai", phone: "+242060000999", email: null, role: "support" },
    });
    const table = screen.getByRole("table", { name: "Équipe" });
    expect(await within(table).findByText("Membre Essai")).toBeVisible();
    expect(within(table).getByText("Invitation en attente")).toBeVisible();
  });

  it("super admin : changer un rôle (motif obligatoire, rôle actuel exclu) ; jamais le sien", async () => {
    navigation.search = "onglet=equipe";
    settings("super_admin");
    server.use(
      http.get(apiUrl("/me"), () => HttpResponse.json(teamMember({ id: 1, role: "super_admin" }))),
    );
    renderInShell();
    const table = await screen.findByRole("table", { name: "Équipe" });
    const self = await within(table).findByRole("row", { name: /Superviseur Démo/ });
    expect(within(self).queryByRole("button")).toBeNull();
    const support = within(table).getByRole("row", { name: /Agent Support Démo/ });
    const user = userEvent.setup();
    await user.click(within(support).getByRole("button", { name: "Changer le rôle" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Changer le rôle de Agent Support Démo ?",
    });
    expect(within(dialog).getByLabelText(/Support \(actuel\)/)).toBeDisabled();
    expect(within(dialog).getByLabelText("Admin")).toHaveFocus();
    await user.click(within(dialog).getByLabelText("Admin"));
    await user.click(within(dialog).getByRole("button", { name: "Changer le rôle" }));
    expect(await within(dialog).findByText("Indiquez le motif.")).toBeVisible();
    await user.type(
      within(dialog).getByLabelText("Motif (obligatoire)"),
      "Responsable des remboursements",
    );
    await user.click(within(dialog).getByRole("button", { name: "Changer le rôle" }));
    expect(await screen.findByText("Rôle de Agent Support Démo : Admin.")).toBeVisible();
    expect(sent[0]).toEqual({
      path: "role 3",
      body: { role: "admin", reason: "Responsable des remboursements" },
    });
  });

  it("super admin : réinitialiser la double authentification d’un membre exige un motif ; refus affiché", async () => {
    navigation.search = "onglet=equipe";
    settings("super_admin");
    server.use(
      http.get(apiUrl("/me"), () => HttpResponse.json(teamMember({ id: 1, role: "super_admin" }))),
    );
    renderInShell();
    const table = await screen.findByRole("table", { name: "Équipe" });
    const admin = await within(table).findByRole("row", { name: /Admin Démo/ });
    // Sans double authentification (le support ici), rien à réinitialiser.
    const support = within(table).getByRole("row", { name: /Agent Support Démo/ });
    expect(within(support).queryByRole("button", { name: /double authentification/ })).toBeNull();
    const user = userEvent.setup();
    await user.click(
      within(admin).getByRole("button", { name: "Réinitialiser la double authentification" }),
    );
    const dialog = await screen.findByRole("alertdialog", {
      name: "Réinitialiser la double authentification de Admin Démo ?",
    });
    await user.click(within(dialog).getByRole("button", { name: "Réinitialiser" }));
    expect(await within(dialog).findByText("Indiquez le motif.")).toBeVisible();
    expect(sent).toEqual([]);
    await user.type(within(dialog).getByLabelText("Motif (obligatoire)"), "Téléphone perdu");
    await user.click(within(dialog).getByRole("button", { name: "Réinitialiser" }));
    expect(
      await screen.findByText(/^Double authentification de Admin Démo réinitialisée/),
    ).toBeVisible();
    expect(sent[0]).toEqual({ path: "reset 2", body: { reason: "Téléphone perdu" } });

    server.use(
      http.put(apiUrl("/admin/team/:id/role"), () =>
        apiError(
          409,
          "TEAM_ACTION_REFUSED",
          "Il doit toujours rester au moins un super admin actif.",
          {
            requestId: "ref-role-1",
          },
        ),
      ),
    );
    await user.click(within(admin).getByRole("button", { name: "Changer le rôle" }));
    const roleDialog = await screen.findByRole("alertdialog");
    await user.click(within(roleDialog).getByLabelText("Support"));
    await user.type(
      within(roleDialog).getByLabelText("Motif (obligatoire)"),
      "Changement d’équipe",
    );
    await user.click(within(roleDialog).getByRole("button", { name: "Changer le rôle" }));
    const alert = await within(roleDialog).findByRole("alert");
    expect(alert).toHaveTextContent("Il doit toujours rester au moins un super admin actif.");
    expect(alert).toHaveTextContent("Référence : ref-role-1");
  });

  it("super admin : programmer un tarif (prérempli, au plus tôt demain), puis « À venir »", async () => {
    navigation.search = "onglet=tarifs";
    settings("super_admin");
    const { container } = renderInShell();
    const table = await screen.findByRole("table", { name: "Tarifs" });
    expect(await within(table).findByText("En vigueur")).toBeVisible();
    expect(within(table).getByText("Clos")).toBeVisible();
    expect(plain(screen.getByText(/Taxes du tarif en vigueur/).textContent)).toContain(
      "TVA 18 %, C.A. 5 % de la TVA, RAV 1 000 FCFA",
    );
    expect(await axeViolations(container)).toEqual([]);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Programmer un nouveau tarif" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Programmer un nouveau tarif" });
    expect(within(dialog).getByLabelText("Prix du kWh (FCFA)")).toHaveValue("49,08");
    expect(within(dialog).getByLabelText("TVA (%)")).toHaveValue("18");
    const price = within(dialog).getByLabelText("Prix du kWh (FCFA)");
    await user.clear(price);
    await user.type(price, "51,2");
    await user.click(within(dialog).getByRole("button", { name: "Programmer le tarif" }));
    expect(
      await within(dialog).findByText("Indiquez la source (5 caractères minimum)."),
    ).toBeVisible();
    expect(sent).toEqual([]);
    await user.type(
      within(dialog).getByLabelText(/^Source \(obligatoire\)/),
      "Arrêté tarifaire du 01/01/2027",
    );
    await user.click(within(dialog).getByRole("button", { name: "Programmer le tarif" }));
    expect(
      await screen.findByText(/^Nouveau tarif BT_DOMESTIQUE programmé à partir du /),
    ).toBeVisible();
    expect(sent[0]?.body).toMatchObject({ price_per_kwh_milli: 51200, vat_rate_bp: 1800 });
    expect(await within(table).findByText("À venir")).toBeVisible();
  });
});
