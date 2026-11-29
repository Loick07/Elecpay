import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiError, apiUrl, healthHandler, shellHandlers, teamMember } from "@/test/api";
import { axeViolations } from "@/test/axe";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";

import { SessionGate } from "../session/session-gate";
import { AppShell } from "../shell/app-shell";
import { anomalyStatusText, indexText, openAnomaliesText, powerText } from "./meter-labels";
import { MetersScreen } from "./meters-screen";

type Role = "support" | "admin" | "super_admin";

const navigation = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: navigation.replace, push: navigation.push }),
  usePathname: () => "/compteurs",
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

const plain = (text: string | null | undefined) => text?.replace(/\s/g, " ");

function row(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    reference: `0300-00${id}`,
    label: "Appartement",
    customer_number: `C-${id}`,
    e2c_center: "POINTE-NOIRE",
    status: "active",
    household_id: 5,
    household_name: "Appartement Loandjili",
    district: "Loandjili",
    owner_name: "Junior Ibara",
    today_status: "received",
    today_index_wh: 18741400,
    last_reading_at: "2026-11-29T23:00:00Z",
    open_anomalies: 0,
    ...overrides,
  };
}

const anomaly = {
  reading_id: 900,
  read_at: "2026-11-28T23:00:00Z",
  index_wh: 18198200,
  previous_index_wh: 18210400,
  reason: "Index en baisse de 12,2 kWh",
  status: null,
  handled_by: null,
  handled_at: null,
  note: null,
};

function reading(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    read_at: "2026-11-28T23:00:00Z",
    index_wh: 18210400,
    consumption_wh: 5400,
    is_estimated: false,
    is_anomaly: false,
    anomaly_reason: null,
    anomaly_status: null,
    ...overrides,
  };
}

function detail(overrides: Record<string, unknown> = {}) {
  return {
    id: 7,
    reference: "0219-7741",
    label: "Appartement",
    customer_number: "C-7741",
    contract_number: null,
    e2c_center: "POINTE-NOIRE",
    subscribed_power_va: 3000,
    status: "active",
    installed_at: null,
    household: {
      id: 5,
      name: "Appartement Loandjili",
      district: "Loandjili",
      city: "Pointe-Noire",
      owner_id: 12,
      owner_name: "Junior Ibara",
    },
    day: "2026-11-30",
    today_status: "anomaly",
    yesterday: reading(1),
    today: reading(2, { index_wh: 18198200, consumption_wh: 0, is_anomaly: true }),
    explanation:
      "Index lu ce matin : 18 198,2 kWh, inférieur au précédent. Un compteur ne recule pas : erreur de lecture probable.",
    last_bill: {
      id: 31,
      reference: "20261103000031",
      period_label: "Sept.–oct. 2026",
      amount_total: 19492,
      status: "overdue",
      due_date: "2026-11-18",
    },
    anomalies: [anomaly],
    recent_readings: [reading(2, { is_anomaly: true }), reading(1)],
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
    ...shellHandlers(role, { anomalies: 1 }),
  ];
}

function renderInShell(ui: React.ReactElement) {
  return renderWithProviders(
    <SessionGate>
      <AppShell>{ui}</AppShell>
    </SessionGate>,
  );
}

const asked: URL[] = [];

/** Liste et détail ; le cadre lit aussi `/admin/meters` (pastille) : déclarés APRÈS lui. */
function meters(role: Role, detailData: () => Record<string, unknown> = () => detail()) {
  server.use(...session(role));
  server.use(
    http.get(apiUrl("/admin/meters"), ({ request }) => {
      asked.push(new URL(request.url));
      return HttpResponse.json({
        items: [
          row(41),
          row(7, {
            reference: "0219-7741",
            today_status: "anomaly",
            today_index_wh: 18198200,
            open_anomalies: 1,
          }),
          row(42, { today_status: "missing", today_index_wh: null }),
          row(43, {
            today_status: "inactive",
            household_id: null,
            household_name: null,
            owner_name: null,
            district: null,
            today_index_wh: null,
          }),
        ],
        total: 4,
        page: 1,
        size: 20,
        day: "2026-11-30",
        counters: {
          attached: 1742,
          received_today: 1739,
          missing_today: 2,
          open_anomalies: 3,
          control_requested: 1,
          inactive: 11,
        },
      });
    }),
    http.get(apiUrl("/admin/meters/7"), () => HttpResponse.json(detailData())),
  );
}

beforeEach(() => {
  asked.length = 0;
  navigation.replace.mockReset();
  navigation.search = "";
  server.use(healthHandler());
});

describe("libellés", () => {
  it("index, puissance, anomalies à traiter, traitement", () => {
    expect(plain(indexText(18741400))).toBe("18 741,4 kWh");
    expect(indexText(null)).toBeNull();
    expect(plain(powerText(6000))).toBe("6 kVA");
    expect(plain(powerText(4400))).toBe("4,4 kVA");
    expect(powerText(null)).toBeNull();
    expect(openAnomaliesText(0)).toBeNull();
    expect(openAnomaliesText(1)).toBe("1 anomalie non traitée");
    expect(openAnomaliesText(2)).toBe("2 anomalies non traitées");
    expect(anomalyStatusText(null)).toBe("À traiter");
    expect(anomalyStatusText("control_requested")).toBe("Relevé de contrôle demandé");
    expect(anomalyStatusText("dismissed")).toBe("Classée sans suite");
  });
});

describe("liste des compteurs (A4)", () => {
  it("indicateurs du jour, états, anomalies à traiter, détachés ; seul champ : la recherche ; axe", async () => {
    meters("support");
    const { container } = renderInShell(<MetersScreen />);
    const table = await screen.findByRole("table", { name: "Compteurs" });
    expect(await within(table).findByText("1 anomalie non traitée")).toBeVisible();
    const kpis = screen.getByRole("region", { name: "Compteurs du jour" });
    expect(plain(kpis.textContent)).toContain("Relevés reçus aujourd’hui1 739 / 1 741");
    expect(plain(kpis.textContent)).toContain("2 manquants");
    expect(plain(kpis.textContent)).toContain("30 derniers jours · 1 contrôle demandé");
    expect(within(table).getByText("Index en baisse")).toBeVisible();
    expect(within(table).getByText("Manquant")).toBeVisible();
    expect(within(table).getByText("Inactif")).toBeVisible();
    expect(within(table).getByText("Compteur détaché")).toBeVisible();
    expect(screen.getByText(/source : simulateur en mode démo/)).toBeVisible();
    const fields = [...container.querySelectorAll("input, textarea, select")].map(
      (field) => field.getAttribute("type") ?? field.tagName.toLowerCase(),
    );
    expect(fields).toEqual(["search"]);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("état du jour dans l’adresse", async () => {
    navigation.search = "today=missing";
    meters("admin");
    renderInShell(<MetersScreen />);
    await screen.findByRole("table", { name: "Compteurs" });
    await waitFor(() =>
      expect(asked.some((url) => url.searchParams.get("size") === "20")).toBe(true),
    );
    expect(
      asked.find((url) => url.searchParams.get("size") === "20")?.searchParams.get("today"),
    ).toBe("missing");
    await userEvent.setup().click(screen.getByRole("button", { name: "Inactifs" }));
    expect(navigation.replace).toHaveBeenLastCalledWith("/compteurs?today=inactive", {
      scroll: false,
    });
  });
});

describe("panneau de détail et anomalies", () => {
  async function openPanel() {
    const table = await screen.findByRole("table", { name: "Compteurs" });
    await userEvent.setup().click(await within(table).findByRole("button", { name: /0219-7741/ }));
    return screen.findByRole("region", { name: "Appartement Loandjili" });
  }

  it("support : index d’hier et d’aujourd’hui, explication, anomalie ; aucun bouton ; axe", async () => {
    meters("support");
    const { container } = renderInShell(<MetersScreen />);
    const panel = await openPanel();
    expect(
      within(panel).getByRole("heading", { level: 2, name: "Appartement Loandjili" }),
    ).toHaveFocus();
    expect(plain(within(panel).getByText(/Junior Ibara · Loandjili · 3 kVA/).textContent)).toBe(
      "Junior Ibara · Loandjili · 3 kVA",
    );
    expect(within(panel).getByText(/Un compteur ne recule pas/)).toBeVisible();
    const anomalies = within(panel).getByRole("region", { name: "Anomalies" });
    expect(within(anomalies).getByText("À traiter")).toBeVisible();
    expect(within(anomalies).getByText(/précédent : 18 210,4/)).toBeVisible();
    expect(within(panel).getByRole("link", { name: "20261103000031" })).toHaveAttribute(
      "href",
      "/factures/31",
    );
    expect(
      within(panel).queryByRole("button", { name: /relevé de contrôle|sans suite/i }),
    ).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("admin : relevé de contrôle (note facultative, envoyée vide) puis classer sans suite (note obligatoire)", async () => {
    const sent: { path: string; body: unknown }[] = [];
    let status: string | null = null;
    meters("admin", () =>
      detail({
        anomalies: [
          {
            ...anomaly,
            status,
            handled_by: status ? "Admin Démo" : null,
            handled_at: status ? "2026-11-30T08:00:00Z" : null,
          },
        ],
      }),
    );
    server.use(
      http.post(apiUrl("/admin/meters/7/anomalies/900/control"), async ({ request }) => {
        sent.push({ path: "control", body: await request.json() });
        status = "control_requested";
        return HttpResponse.json({
          reading_id: 900,
          meter_id: 7,
          status: "control_requested",
          handled_at: "2026-11-30T08:00:00Z",
        });
      }),
      http.post(apiUrl("/admin/meters/7/anomalies/900/dismiss"), async ({ request }) => {
        sent.push({ path: "dismiss", body: await request.json() });
        status = "dismissed";
        return HttpResponse.json({
          reading_id: 900,
          meter_id: 7,
          status: "dismissed",
          handled_at: "2026-11-30T08:05:00Z",
        });
      }),
    );
    renderInShell(<MetersScreen />);
    const panel = await openPanel();
    const user = userEvent.setup();
    await user.click(within(panel).getByRole("button", { name: "Demander un relevé de contrôle" }));
    const control = await screen.findByRole("alertdialog", {
      name: "Demander un relevé de contrôle pour 0219-7741 ?",
    });
    expect(within(control).getByText(/Facultative ; sinon au moins 5 caractères/)).toBeVisible();
    await user.click(within(control).getByRole("button", { name: "Demander le relevé" }));
    expect(await screen.findByText("Relevé de contrôle demandé.")).toBeVisible();
    expect(sent[0]).toEqual({ path: "control", body: { note: null } });
    expect(
      await within(panel).findByText(/Relevé de contrôle demandé par Admin Démo/),
    ).toBeVisible();
    expect(
      within(panel).queryByRole("button", { name: "Demander un relevé de contrôle" }),
    ).toBeNull();

    await user.click(within(panel).getByRole("button", { name: "Classer sans suite" }));
    const dismiss = await screen.findByRole("alertdialog", {
      name: "Classer l’anomalie de 0219-7741 sans suite ?",
    });
    const note = within(dismiss).getByLabelText("Note (obligatoire) : pourquoi sans suite");
    await user.click(within(dismiss).getByRole("button", { name: "Classer sans suite" }));
    expect(await within(dismiss).findByText("Indiquez la note.")).toBeVisible();
    await user.type(note, "Vu");
    await user.click(within(dismiss).getByRole("button", { name: "Classer sans suite" }));
    expect(
      await within(dismiss).findByText("Note trop courte : 5 caractères minimum."),
    ).toBeVisible();
    expect(sent).toHaveLength(1);
    await user.clear(note);
    await user.type(note, "Erreur de lecture ponctuelle");
    await user.click(within(dismiss).getByRole("button", { name: "Classer sans suite" }));
    expect(await screen.findByText("Anomalie classée sans suite.")).toBeVisible();
    expect(sent[1]).toEqual({ path: "dismiss", body: { note: "Erreur de lecture ponctuelle" } });
  });

  it("anomalie déjà traitée (409) : message et référence dans la fenêtre", async () => {
    meters("admin");
    server.use(
      http.post(apiUrl("/admin/meters/7/anomalies/900/control"), () =>
        apiError(409, "METER_ACTION_REFUSED", "Cette anomalie a déjà été traitée.", {
          requestId: "ref-compteur-1",
        }),
      ),
    );
    renderInShell(<MetersScreen />);
    const panel = await openPanel();
    const user = userEvent.setup();
    await user.click(within(panel).getByRole("button", { name: "Demander un relevé de contrôle" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Demander le relevé" }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("Cette anomalie a déjà été traitée.");
    expect(alert).toHaveTextContent("Référence : ref-compteur-1");
  });

  it("Échap ferme le panneau et rend le focus à la ligne", async () => {
    meters("support");
    renderInShell(<MetersScreen />);
    const panel = await openPanel();
    const user = userEvent.setup();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(panel).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("button", { name: /0219-7741/ })).toHaveFocus());
  });
});
