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
import {
  brazzavilleToUtc,
  clientsText,
  readRateText,
  scheduleError,
  utcToBrazzaville,
} from "./announcement-labels";
import { NotificationsScreen } from "./notifications-screen";

type Role = "support" | "admin" | "super_admin";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/notifications",
  useSearchParams: () => new URLSearchParams(),
}));

const plain = (text: string | null | undefined) => text?.replace(/\s/g, " ");

type Row = components["schemas"]["AnnouncementRow"];

function announcement(id: number, overrides: Record<string, unknown> = {}): Row {
  return {
    id,
    title: "Vos factures de septembre–octobre sont disponibles",
    body: "Retrouvez-les dans l’onglet Factures de l’application.",
    audience: "all",
    audience_label: "Tous les clients",
    district: null,
    user_id: null,
    status: "sent",
    scheduled_at: null,
    sent_at: "2026-11-03T08:00:00Z",
    cancelled_at: null,
    recipients: 1271,
    read: 941,
    read_rate_percent: 74.03,
    created_by: "Christelle Mabiala",
    created_at: "2026-11-03T08:00:00Z",
    ...overrides,
  } as Row;
}

const settings: components["schemas"]["AlertSettingsPublic"] = {
  due_soon: true,
  overdue: true,
  high_consumption: true,
  updated_at: null,
  updated_by: null,
};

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
let alerts = { ...settings };
let rows: Row[] = [];

function api(role: Role) {
  server.use(...session(role));
  server.use(
    http.get(apiUrl("/admin/announcements"), () =>
      HttpResponse.json({ items: rows, total: rows.length, page: 1, size: 20 }),
    ),
    http.get(apiUrl("/admin/announcements/audience"), ({ request }) => {
      const query = new URL(request.url).searchParams;
      const audience = query.get("audience");
      const recipients =
        audience === "all" ? 13 : audience === "overdue" ? 4 : audience === "district" ? 2 : 1;
      const label =
        audience === "district"
          ? `Quartier ${query.get("district")}`
          : audience === "client"
            ? "Client : Patrick Loubaki"
            : "Tous les clients";
      return HttpResponse.json({ audience, label, recipients });
    }),
    http.get(apiUrl("/admin/announcements/districts"), () =>
      HttpResponse.json([
        { district: "Mpita", households: 2 },
        { district: "Loandjili", households: 1 },
      ]),
    ),
    http.get(apiUrl("/admin/users"), () =>
      HttpResponse.json({
        items: [
          {
            id: 105,
            full_name: "Patrick Loubaki",
            phone: "+242060000105",
            email: null,
            role: "client",
            is_delegated_payer: false,
            households: 1,
            unpaid: { count: 0, overdue_days: null, pending_payment: false },
            last_login_at: null,
            is_active: true,
            created_at: "2026-11-01T08:00:00Z",
          },
        ],
        total: 1,
        page: 1,
        size: 5,
        counts: { total: 1, active: 1 },
      }),
    ),
    http.post(apiUrl("/admin/announcements"), async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      sent.push({ path: "create", body });
      const scheduled = body.scheduled_at !== null;
      const row = announcement(99, {
        title: body.title,
        body: body.body,
        status: scheduled ? "scheduled" : "sent",
        scheduled_at: scheduled ? body.scheduled_at : null,
        sent_at: scheduled ? null : "2026-11-30T09:00:00Z",
        recipients: scheduled ? null : 13,
        read: scheduled ? null : 0,
        read_rate_percent: scheduled ? null : 0,
        created_by: "Admin Démo",
      });
      rows = [row, ...rows];
      return HttpResponse.json(row, { status: 201 });
    }),
    http.post(apiUrl("/admin/announcements/:id/cancel"), ({ params }) => {
      sent.push({ path: `cancel ${params.id as string}`, body: null });
      rows = rows.map((row) =>
        row.id === Number(params.id)
          ? { ...row, status: "cancelled", cancelled_at: "2026-11-30T09:10:00Z" }
          : row,
      );
      return HttpResponse.json(rows.find((row) => row.id === Number(params.id)));
    }),
    http.get(apiUrl("/admin/alert-settings"), () => HttpResponse.json(alerts)),
    http.put(apiUrl("/admin/alert-settings"), async ({ request }) => {
      const body = (await request.json()) as typeof settings;
      sent.push({ path: "alerts", body });
      alerts = {
        ...alerts,
        ...body,
        updated_at: "2026-11-30T09:20:00Z",
        updated_by: "Admin Démo",
      };
      return HttpResponse.json(alerts);
    }),
  );
}

function renderInShell() {
  return renderWithProviders(
    <SessionGate>
      <AppShell>
        <NotificationsScreen />
      </AppShell>
    </SessionGate>,
  );
}

beforeEach(() => {
  sent.length = 0;
  alerts = { ...settings };
  rows = [
    announcement(1),
    announcement(2, { title: "Rappel : factures en retard", read_rate_percent: 88 }),
  ];
  server.use(healthHandler());
});

describe("libellés", () => {
  it("heure de Brazzaville (UTC+1) dans les deux sens ; bornes de programmation du backend", () => {
    expect(brazzavilleToUtc("2026-11-30T09:00")?.toISOString()).toBe("2026-11-30T08:00:00.000Z");
    expect(brazzavilleToUtc("2027-01-01T00:30")?.toISOString()).toBe("2026-12-31T23:30:00.000Z");
    expect(brazzavilleToUtc("demain")).toBeNull();
    expect(utcToBrazzaville(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01T00:30");
    const now = new Date("2026-11-30T08:00:00Z");
    expect(scheduleError(null, now)).toBe("Choisissez la date et l’heure de l’envoi.");
    expect(scheduleError(new Date("2026-11-30T08:04:00Z"), now)).toMatch(/au moins 5 minutes/);
    expect(scheduleError(new Date("2026-11-30T08:05:00Z"), now)).toBeNull();
    expect(scheduleError(new Date("2027-03-01T08:00:00Z"), now)).toBe(
      "Programmation limitée à 90 jours.",
    );
  });

  it("nombre de clients et taux de lecture", () => {
    expect(plain(clientsText(1271))).toBe("1 271 clients");
    expect(clientsText(1)).toBe("1 client");
    expect(plain(readRateText(74.03))).toBe("74 %");
    expect(readRateText(null)).toBe("—");
  });
});

describe("écran Notifications (A9)", () => {
  it("admin : destinataires comptés avant l’envoi, aperçu, alertes, annonces ; axe", async () => {
    api("admin");
    const { container } = renderInShell();
    expect(await screen.findByRole("button", { name: "Tous les clients · 13" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(await screen.findByRole("button", { name: "Factures en retard · 4" })).toBeVisible();
    expect(screen.getByText("13 clients la recevraient maintenant.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Envoyer à 13 clients" })).toBeEnabled();
    expect(screen.getByText(/Notifications push sur le téléphone : phase 2/)).toBeVisible();
    const table = screen.getByRole("table", { name: "Annonces" });
    expect(plain(within(table).getAllByRole("row")[1]?.textContent)).toContain(
      "Tous les clients · 1 271",
    );
    expect(plain(within(table).getAllByRole("row")[1]?.textContent)).toContain("74 %");
    expect(await screen.findByRole("switch", { name: /Échéance proche/ })).toBeEnabled();
    expect(screen.getAllByText("Toujours envoyée")).toHaveLength(3);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("envoi immédiat : titre et message vérifiés, confirmation, avis, liste relue", async () => {
    api("admin");
    renderInShell();
    const user = userEvent.setup();
    const send = await screen.findByRole("button", { name: "Envoyer à 13 clients" });
    await user.click(send);
    expect(await screen.findByText("Indiquez le titre.")).toBeVisible();
    expect(screen.getByText("Indiquez le message.")).toBeVisible();
    await user.type(screen.getByLabelText("Titre"), "Coupure programmée");
    await user.type(screen.getByLabelText("Message"), "Travaux");
    await user.click(send);
    expect(await screen.findByText("Message trop court : 10 caractères minimum.")).toBeVisible();
    await user.type(screen.getByLabelText("Message"), " sur le réseau jeudi de 8 h à 12 h.");
    // L'aperçu suit la saisie.
    expect(screen.getAllByText("Coupure programmée").length).toBeGreaterThan(0);
    await user.click(send);
    const dialog = await screen.findByRole("alertdialog", {
      name: "Envoyer l’annonce à 13 clients ?",
    });
    expect(sent).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Envoyer maintenant" }));
    expect(await screen.findByText("Annonce envoyée à 13 clients.")).toBeVisible();
    expect(sent[0]).toEqual({
      path: "create",
      body: {
        title: "Coupure programmée",
        body: "Travaux sur le réseau jeudi de 8 h à 12 h.",
        audience: "all",
        district: null,
        user_id: null,
        scheduled_at: null,
      },
    });
    expect(screen.getByLabelText("Titre")).toHaveValue("");
    expect(
      await within(screen.getByRole("table", { name: "Annonces" })).findByText(
        "Coupure programmée",
      ),
    ).toBeVisible();
  });

  it("un quartier puis un client : nombre de destinataires, cible envoyée", async () => {
    api("admin");
    renderInShell();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /^Un quartier/ }));
    expect(
      screen.getByText("Choisissez un quartier pour connaître le nombre de destinataires."),
    ).toBeVisible();
    await user.selectOptions(await screen.findByLabelText("Quartier"), "Mpita");
    expect(await screen.findByText("2 clients la recevraient maintenant.")).toBeVisible();

    await user.click(screen.getByRole("button", { name: /^Un client/ }));
    await user.type(screen.getByLabelText("Client (nom ou téléphone)"), "Patrick");
    await user.click(await screen.findByRole("button", { name: /Patrick Loubaki/ }));
    expect(await screen.findByText("1 client la recevrait maintenant.")).toBeVisible();
    await user.type(screen.getByLabelText("Titre"), "Votre compteur");
    await user.type(screen.getByLabelText("Message"), "Un agent passera relever votre index.");
    await user.click(screen.getByRole("button", { name: "Envoyer à 1 client" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Envoyer maintenant",
      }),
    );
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body).toMatchObject({ audience: "client", user_id: 105, district: null });
  });

  it("programmer : trop tôt refusé sans envoi, puis programmée en UTC ; annuler l’envoi", async () => {
    api("admin");
    renderInShell();
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Titre"), "Maintenance dimanche");
    await user.type(screen.getByLabelText("Message"), "ElecPay sera indisponible de 2 h à 4 h.");
    await user.click(screen.getByRole("button", { name: "Programmer" }));
    const when = screen.getByLabelText("Date et heure de l’envoi (heure de Brazzaville)");
    await user.clear(when);
    await user.type(when, utcToBrazzaville(new Date(Date.now() + 60_000)));
    await user.click(screen.getByRole("button", { name: "Programmer l’envoi" }));
    expect(await screen.findByText(/au moins 5 minutes à l’avance/)).toBeVisible();
    expect(sent).toEqual([]);
    const later = new Date(Date.now() + 2 * 24 * 3600_000);
    later.setUTCSeconds(0, 0);
    await user.clear(when);
    await user.type(when, utcToBrazzaville(later));
    await user.click(screen.getByRole("button", { name: "Programmer l’envoi" }));
    expect(await screen.findByText(/^Annonce programmée pour le /)).toBeVisible();
    expect(sent[0]?.body).toMatchObject({ scheduled_at: later.toISOString() });

    const table = screen.getByRole("table", { name: "Annonces" });
    expect(await within(table).findByText("programmée")).toBeVisible();
    await user.click(within(table).getByRole("button", { name: "Annuler l’envoi" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Annuler l’envoi de cette annonce ?",
    });
    await user.click(within(dialog).getByRole("button", { name: "Annuler l’envoi" }));
    expect(await screen.findByText("Envoi annulé : l’annonce ne partira pas.")).toBeVisible();
    expect(sent[1]).toEqual({ path: "cancel 99", body: null });
    expect(await within(table).findByText(/^annulée le /)).toBeVisible();
  });

  it("refus de l’API (aucun destinataire) : message et référence", async () => {
    api("admin");
    server.use(
      http.post(apiUrl("/admin/announcements"), () =>
        apiError(422, "ANNOUNCEMENT_REFUSED", "Aucun destinataire pour cette cible aujourd'hui.", {
          requestId: "ref-annonce-1",
        }),
      ),
    );
    renderInShell();
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Titre"), "Rappel");
    await user.type(screen.getByLabelText("Message"), "Pensez à régler vos factures.");
    await user.click(await screen.findByRole("button", { name: "Envoyer à 13 clients" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Envoyer maintenant" }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("Aucun destinataire pour cette cible aujourd'hui.");
    expect(alert).toHaveTextContent("Référence : ref-annonce-1");
  });

  it("alertes : couper demande une confirmation (toute la plateforme), rallumer non", async () => {
    api("admin");
    renderInShell();
    const user = userEvent.setup();
    const overdue = await screen.findByRole("switch", { name: /Facture en retard/ });
    await waitFor(() => expect(overdue).toBeEnabled());
    expect(overdue).toHaveAttribute("aria-checked", "true");
    await user.click(overdue);
    const dialog = await screen.findByRole("alertdialog", {
      name: "Couper l’alerte « Facture en retard » pour toute la plateforme ?",
    });
    expect(sent).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Couper l’alerte" }));
    expect(
      await screen.findByText("Alerte « Facture en retard » coupée pour toute la plateforme."),
    ).toBeVisible();
    expect(sent[0]).toEqual({
      path: "alerts",
      body: { due_soon: true, overdue: false, high_consumption: true },
    });
    await waitFor(() => expect(overdue).toHaveAttribute("aria-checked", "false"));
    expect(screen.getByText(/Modifié le .* par Admin Démo/)).toBeVisible();
    await user.click(overdue);
    expect(
      await screen.findByText("Alerte « Facture en retard » activée pour toute la plateforme."),
    ).toBeVisible();
    expect(sent[1]?.body).toEqual({ due_soon: true, overdue: true, high_consumption: true });
  });

  it("support : ni rédaction, ni annulation, interrupteurs en lecture seule", async () => {
    rows = [
      announcement(3, { status: "scheduled", scheduled_at: "2026-12-01T08:00:00Z", sent_at: null }),
    ];
    api("support");
    const { container } = renderInShell();
    expect(
      await screen.findByText(/L’envoi d’annonces est réservé aux administrateurs/),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Nouvelle annonce" })).toBeNull();
    const table = await screen.findByRole("table", { name: "Annonces" });
    expect(await within(table).findByText("programmée")).toBeVisible();
    expect(within(table).queryByRole("button", { name: "Annuler l’envoi" })).toBeNull();
    for (const toggle of await screen.findAllByRole("switch")) expect(toggle).toBeDisabled();
    expect(screen.getByText(/Réglage réservé aux administrateurs/)).toBeVisible();
    expect(container.querySelectorAll("input, textarea, select")).toHaveLength(0);
    expect(await axeViolations(container)).toEqual([]);
  });
});
