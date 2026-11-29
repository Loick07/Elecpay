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
import { cancelBlockedReason } from "./bill-actions";
import { BillDetail } from "./bill-detail";
import { lineDetail, recentMonths } from "./bill-labels";
import { BillsScreen } from "./bills-screen";

type Role = "support" | "admin" | "super_admin";
type BillLine = components["schemas"]["BillLinePublic"];

const navigation = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: navigation.replace, push: navigation.push }),
  usePathname: () => "/factures",
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

function row(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    reference: `2026110300012${id}`,
    meter_id: 3,
    meter_reference: "0377-1209",
    household_id: 7,
    household_name: "Boutique Tié-Tié",
    owner_name: "Loick Makosso",
    period_label: "Sept.–oct. 2026",
    period_start: "2026-09-01",
    consumption_wh: 321400,
    amount_total: 25818,
    issued_at: "2026-11-03T07:00:00Z",
    due_date: "2026-11-18",
    status: "unpaid",
    days_overdue: 0,
    paid_at: null,
    ...overrides,
  };
}

const LINES: BillLine[] = [
  [1, "energy", "Montant consommation", 15774, 321400, 49080, null, "kWh"],
  [2, "fixed_fee", "Droit à la consommation", 5100, 2000, 2550000, null, "mois"],
  [3, "vat", "T.V.A.", 3757, null, null, 1800, null],
  [4, "additional_tax", "Centimes additionnels (C.A.)", 187, null, null, 500, null],
  [5, "audiovisual_fee", "Redevance audiovisuelle (RAV)", 1000, null, null, null, null],
  [6, "stamp", "Timbre électronique", 0, null, null, null, null],
].map(([position, kind, label, amount, quantity, price, rate, unit]) => ({
  position,
  kind,
  label,
  amount,
  quantity_milli: quantity,
  quantity: quantity === null ? null : Number(quantity) / 1000,
  unit_price_milli: price,
  unit_price: price === null ? null : Number(price) / 1000,
  rate_bp: rate,
  rate_percent: rate === null ? null : Number(rate) / 100,
  base_amount: rate === null ? null : 20874,
  unit,
})) as BillLine[];

function detail(overrides: Record<string, unknown> = {}) {
  return {
    ...row(1),
    meter_label: "Boutique",
    customer_number: "C-1209",
    contract_number: null,
    e2c_center: null,
    period_end: "2026-10-31",
    months_count: 2,
    previous_index_wh: 26840900,
    current_index_wh: 27162300,
    billed_power_va: 9000,
    amount_ht: 20874,
    amount_tax: 3944,
    amount_fees: 1000,
    lines: LINES,
    tariff: {
      id: 1,
      code: "TRF-2026-01",
      label: "Basse tension",
      price_per_kwh_milli: 49080,
      is_assumption: true,
    },
    readings: {
      bill_source: "simulated",
      by_source: { simulated: 61 },
      daily_readings: 61,
      estimated: 0,
      anomalies: 0,
      previous: null,
      current: null,
    },
    authorized_payers: [
      { user_id: 9, full_name: "Loick Makosso", phone: "+242061234567", role: "owner" },
      { user_id: 10, full_name: "Grâce Ngoma", phone: "+242054128810", role: "payer" },
    ],
    transactions: [],
    history: [
      {
        at: "2026-11-03T07:00:00Z",
        action: "bill.issued",
        label: "Facture émise",
        actor_name: null,
        detail: "à payer avant le 18/11/2026",
      },
    ],
    cancelled_at: null,
    cancelled_reason: null,
    cancelled_by: null,
    replaces: null,
    replaced_by: null,
    can_cancel: true,
    can_reissue: false,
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

describe("libellés", () => {
  it("détail d’une ligne comme la maquette A6", () => {
    // Mêmes textes que l'application (bills_rules.dart) ; espaces insécables du module des formats.
    const plain = (text: string | null) => text?.replace(/\s/g, " ");
    expect(plain(lineDetail(LINES[0]!))).toBe("321,4 kWh × 49,08 FCFA");
    expect(plain(lineDetail(LINES[1]!))).toBe("2 mois × 2 550 FCFA");
    expect(plain(lineDetail(LINES[2]!))).toBe("18 % du hors taxes");
    expect(plain(lineDetail(LINES[3]!))).toBe("5 % de la TVA");
    expect(lineDetail(LINES[4]!)).toBe("Montant fixe, sans TVA");
    expect(lineDetail(LINES[5]!)).toBeNull();
  });

  it("douze derniers mois, heure de Brazzaville (le 31 déc. à 23 h 30 UTC est déjà janvier)", () => {
    const months = recentMonths(new Date("2026-12-31T23:30:00Z"));
    expect(months).toHaveLength(12);
    expect(months[0]?.value).toBe("2027-01");
    expect(months[11]?.value).toBe("2026-02");
  });

  it("annulation impossible : la raison dite", () => {
    expect(cancelBlockedReason({ status: "paid", can_cancel: false })).toBe(
      "Facture payée : elle ne peut plus être annulée.",
    );
    expect(cancelBlockedReason({ status: "unpaid", can_cancel: true })).toBeNull();
  });
});

describe("liste des factures (A5)", () => {
  const asked: URL[] = [];
  beforeEach(() => {
    asked.length = 0;
    server.use(
      ...session("admin"),
      http.get(apiUrl("/admin/bills"), ({ request }) => {
        asked.push(new URL(request.url));
        return HttpResponse.json({
          items: [row(1), row(2, { status: "paid", paid_at: "2026-11-12T10:00:00Z" })],
          total: 2,
          page: 1,
          size: 20,
          totals: {
            month: "2026-11",
            issued: 1380,
            billed: 39612300,
            collected: 33402700,
            remaining: 6133500,
            overdue: 37,
            cancelled: 3,
          },
        });
      }),
    );
  });

  it("totaux du mois, colonnes, lien vers la fiche, export ; aucun champ de montant ; axe", async () => {
    const { container } = renderInShell(<BillsScreen />);
    const table = await screen.findByRole("table", { name: "Factures" });
    expect(await within(table).findByRole("link", { name: "20261103000121" })).toHaveAttribute(
      "href",
      "/factures/1",
    );
    const totals = screen.getByRole("region", { name: /Factures émises en/ });
    expect(within(totals).getByText(/dont 37 en retard · 3 annulées à part/)).toBeVisible();
    expect(within(table).getAllByText("Payée")[0]).toBeVisible();
    expect(await screen.findByRole("button", { name: "Exporter (CSV)" })).toBeVisible();
    // Seuls champs : la recherche et le mois (jamais un montant).
    const fields = [...container.querySelectorAll("input, textarea, select")].map(
      (field) => field.getAttribute("type") ?? field.tagName.toLowerCase(),
    );
    expect(fields).toEqual(["search", "select"]);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("statut et mois dans l’adresse", async () => {
    navigation.search = "status=overdue&month=2026-09";
    renderInShell(<BillsScreen />);
    await screen.findByRole("table", { name: "Factures" });
    await waitFor(() => expect(asked.length).toBeGreaterThan(0));
    expect(asked[0]?.searchParams.get("status")).toBe("overdue");
    expect(asked[0]?.searchParams.get("month")).toBe("2026-09");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Payées" }));
    expect(navigation.replace).toHaveBeenLastCalledWith("/factures?status=paid&month=2026-09", {
      scroll: false,
    });
    await user.selectOptions(screen.getByLabelText("Mois d’émission"), "");
    expect(navigation.replace).toHaveBeenLastCalledWith("/factures?status=paid", { scroll: false });
  });
});

describe("fiche d’une facture (A6)", () => {
  const detailHandler = (data: Record<string, unknown>) =>
    http.get(apiUrl("/admin/bills/1"), () => HttpResponse.json(data));

  it("lignes E²C avec le total hors taxes, période, index, tarif, source, payeurs ; aucun champ ; axe", async () => {
    server.use(...session("support"), detailHandler(detail()));
    const { container } = renderInShell(<BillDetail id={1} />);
    expect(
      await screen.findByRole("heading", { level: 1, name: /Sept.–oct. 2026 · Boutique Tié-Tié/ }),
    ).toBeVisible();
    const lines = screen.getByRole("region", { name: "Lignes de la facture" });
    const labels = within(lines)
      .getAllByRole("term")
      .map((term) => term.firstChild?.textContent);
    expect(labels).toEqual([
      "Montant consommation",
      "Droit à la consommation",
      "Total hors taxes",
      "T.V.A.",
      "Centimes additionnels (C.A.)",
      "Redevance audiovisuelle (RAV)",
      "Timbre électronique",
      "Total",
    ]);
    expect(within(lines).getByText(/hypothèse à confirmer/)).toBeVisible();
    const info = screen.getByRole("region", { name: "Période, compteur et relevés" });
    expect(within(info).getByText(/26 840,9 → 27 162,3 kWh/)).toBeVisible();
    expect(within(info).getByText(/Simulateur \(mode démo\) · 61 relevés, 0 estimé/)).toBeVisible();
    expect(within(info).getByText(/Grâce Ngoma \(payeur délégué\)/)).toBeVisible();
    expect(screen.getByText("Facture émise")).toBeVisible();
    // Support : aucune action ; aucun champ de saisie sur la fiche.
    expect(screen.queryByRole("button", { name: /Annuler|Réémettre/ })).toBeNull();
    expect(container.querySelectorAll("input, textarea, select")).toHaveLength(0);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("facture annulée : bandeau (auteur, motif), lien vers la réémise ; historique « X a annulé »", async () => {
    server.use(
      ...session("admin"),
      detailHandler(
        detail({
          status: "cancelled",
          can_cancel: false,
          can_reissue: false,
          cancelled_at: "2026-11-20T09:00:00Z",
          cancelled_by: "Admin Démo",
          cancelled_reason: "Index de fin erroné",
          replaced_by: {
            id: 9,
            reference: "20261120000001",
            amount_total: 24000,
            status: "unpaid",
          },
          history: [
            {
              at: "2026-11-20T09:00:00Z",
              action: "bill.cancel",
              label: "a annulé une facture",
              actor_name: "Admin Démo",
              detail: "Index de fin erroné",
            },
          ],
        }),
      ),
    );
    renderInShell(<BillDetail id={1} />);
    expect(
      await screen.findByText(/par Admin Démo · motif : « Index de fin erroné »/),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "N° 20261120000001" })).toHaveAttribute(
      "href",
      "/factures/9",
    );
    expect(screen.getByText("Admin Démo a annulé une facture")).toBeVisible();
  });

  it("facture payée (admin) : pas d’annulation, la raison est dite", async () => {
    server.use(...session("admin"), detailHandler(detail({ status: "paid", can_cancel: false })));
    renderInShell(<BillDetail id={1} />);
    expect(
      await screen.findByText("Facture payée : elle ne peut plus être annulée."),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Annuler la facture" })).toBeNull();
  });

  it("annuler : motif de moins de 10 caractères refusé, puis envoyé ; avis ; relue", async () => {
    let cancelled = false;
    const sent: unknown[] = [];
    server.use(
      ...session("admin"),
      http.get(apiUrl("/admin/bills/1"), () =>
        HttpResponse.json(
          cancelled
            ? detail({
                status: "cancelled",
                can_cancel: false,
                can_reissue: true,
                cancelled_reason: "Index de fin erroné",
              })
            : detail(),
        ),
      ),
      http.post(apiUrl("/admin/bills/1/cancel"), async ({ request }) => {
        sent.push(await request.json());
        cancelled = true;
        return HttpResponse.json({
          id: 1,
          status: "cancelled",
          cancelled_at: "2026-11-20T09:00:00Z",
          cancelled_reason: "Index de fin erroné",
        });
      }),
    );
    renderInShell(<BillDetail id={1} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Annuler la facture" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Annuler la facture N° 20261103000121 ?",
    });
    await user.type(within(dialog).getByLabelText("Motif de l’annulation (obligatoire)"), "Erreur");
    await user.click(within(dialog).getByRole("button", { name: "Annuler la facture" }));
    expect(
      await within(dialog).findByText("Motif trop court : 10 caractères minimum."),
    ).toBeVisible();
    expect(sent).toEqual([]);
    await user.type(
      within(dialog).getByLabelText("Motif de l’annulation (obligatoire)"),
      " d’index",
    );
    await user.click(within(dialog).getByRole("button", { name: "Annuler la facture" }));
    expect(await screen.findByText("Facture annulée.")).toBeVisible();
    expect(sent).toEqual([{ reason: "Erreur d’index" }]);
    expect(await screen.findByRole("button", { name: "Réémettre la facture" })).toBeVisible();
  });

  it("réémettre : motif, avis, ouverture de la nouvelle facture", async () => {
    server.use(
      ...session("admin"),
      detailHandler(detail({ status: "cancelled", can_cancel: false, can_reissue: true })),
      http.post(apiUrl("/admin/bills/1/reissue"), () =>
        HttpResponse.json({
          cancelled_bill_id: 1,
          bill: row(9, { reference: "20261120000001" }),
          notifications: 2,
        }),
      ),
    );
    renderInShell(<BillDetail id={1} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Réémettre la facture" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.type(
      within(dialog).getByLabelText("Motif de la réémission (obligatoire)"),
      "Correction de l’index",
    );
    await user.click(within(dialog).getByRole("button", { name: "Réémettre" }));
    expect(
      await screen.findByText("Facture réémise : N° 20261120000001. 2 personnes prévenues."),
    ).toBeVisible();
    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/factures/9"));
  });

  it("refus du serveur (paiement en cours) : message et référence dans la fenêtre", async () => {
    server.use(
      ...session("admin"),
      detailHandler(detail()),
      http.post(apiUrl("/admin/bills/1/cancel"), () =>
        apiError(409, "BILL_ACTION_REFUSED", "Paiement en cours : annulation impossible.", {
          requestId: "ref-annul-2",
        }),
      ),
    );
    renderInShell(<BillDetail id={1} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Annuler la facture" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.type(
      within(dialog).getByLabelText("Motif de l’annulation (obligatoire)"),
      "Index de fin erroné",
    );
    await user.click(within(dialog).getByRole("button", { name: "Annuler la facture" }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("Paiement en cours : annulation impossible.");
    expect(alert).toHaveTextContent("Référence : ref-annul-2");
  });

  it("facture inexistante : « Cette facture n’existe pas »", async () => {
    server.use(
      ...session("admin"),
      http.get(apiUrl("/admin/bills/1"), () =>
        apiError(404, "BILL_NOT_FOUND", "Facture introuvable."),
      ),
    );
    renderInShell(<BillDetail id={1} />);
    expect(await screen.findByText("Cette facture n’existe pas")).toBeVisible();
  });
});

describe("« Télécharger le PDF » (DA4.1)", () => {
  function captureDownloads() {
    const saved: string[] = [];
    URL.createObjectURL = vi.fn(() => "blob:essai");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
    return saved;
  }

  it("support : le PDF du foyer, enregistré sous son nom ; l’historique est relu", async () => {
    const saved = captureDownloads();
    let detailReads = 0;
    server.use(
      ...session("support"),
      http.get(apiUrl("/admin/bills/1"), () => {
        detailReads += 1;
        return HttpResponse.json(detail({ can_cancel: false }));
      }),
      http.get(
        apiUrl("/admin/bills/1/pdf"),
        () =>
          new HttpResponse("%PDF-1.4 essai", {
            headers: {
              "content-type": "application/pdf",
              "content-disposition": 'attachment; filename="facture-20261103000121.pdf"',
            },
          }),
      ),
    );
    renderInShell(<BillDetail id={1} />);
    const button = await screen.findByRole("button", { name: "Télécharger le PDF" });
    expect(button).toHaveAccessibleDescription("Données personnelles : inscrit au journal.");
    await userEvent.setup().click(button);
    expect(
      await screen.findByText(
        "PDF téléchargé : facture-20261103000121.pdf. Téléchargement inscrit au journal.",
      ),
    ).toBeVisible();
    expect(saved).toEqual(["facture-20261103000121.pdf"]);
    await waitFor(() => expect(detailReads).toBe(2));
  });

  it("compteur détaché (409) : avis d’erreur avec le message de l’API", async () => {
    const saved = captureDownloads();
    server.use(
      ...session("admin"),
      http.get(apiUrl("/admin/bills/1"), () => HttpResponse.json(detail())),
      http.get(apiUrl("/admin/bills/1/pdf"), () =>
        apiError(409, "BILL_PDF_UNAVAILABLE", "Compteur détaché de son foyer : PDF indisponible.", {
          requestId: "ref-pdf-1",
        }),
      ),
    );
    renderInShell(<BillDetail id={1} />);
    await userEvent
      .setup()
      .click(await screen.findByRole("button", { name: "Télécharger le PDF" }));
    expect(
      await screen.findByText(
        "PDF indisponible. Compteur détaché de son foyer : PDF indisponible. (référence : ref-pdf-1)",
      ),
    ).toBeVisible();
    expect(saved).toEqual([]);
  });
});
