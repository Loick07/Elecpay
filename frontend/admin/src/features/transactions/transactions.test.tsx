import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiUrl, healthHandler, shellHandlers, teamMember } from "@/test/api";
import { axeViolations } from "@/test/axe";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";

import { SessionGate } from "../session/session-gate";
import { AppShell } from "../shell/app-shell";
import {
  comparisonValue,
  concordance,
  detailRefetchInterval,
  durationText,
  recentDays,
  statusNote,
  timelineDetail,
} from "./transaction-labels";
import { TransactionsScreen } from "./transactions-screen";

type Role = "support" | "admin" | "super_admin";

const navigation = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: navigation.replace, push: navigation.push }),
  usePathname: () => "/transactions",
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

function transactionRow(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    reference: `TX-${String(id).padStart(8, "0")}`,
    bill_id: 96,
    bill_reference: "20261103000096",
    payer_id: 12,
    payer_name: "Prisca Loemba",
    phone_number: "+242 06 *** ** 45",
    operator: "mtn",
    operator_label: "MTN MoMo",
    amount: 38575,
    status: "en_attente",
    failure_reason: null,
    initiated_at: minutesAgo(14),
    confirmed_at: null,
    pin_entered: true,
    to_reconcile: false,
    open_dispute: false,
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
  it("quatorze derniers jours, heure de Brazzaville (le 31 déc. à 23 h 30 UTC est déjà le 1er janv.)", () => {
    const days = recentDays(new Date("2026-12-31T23:30:00Z"));
    expect(days).toHaveLength(14);
    expect(days[0]?.value).toBe("2027-01-01");
    expect(days[0]?.label.replace(/\s/g, " ")).toBe("Aujourd’hui · 1er janv.");
    expect(days[1]?.label.replace(/\s/g, " ")).toBe("Hier · 31 déc.");
    expect(days[13]?.value).toBe("2026-12-19");
  });

  it("durées : secondes, minutes, heures", () => {
    expect(durationText(38)).toBe("38 s");
    expect(durationText(72)).toBe("1 min 12 s");
    expect(durationText(14 * 60 + 5)).toBe("14 min");
    expect(durationText(2 * 3600 + 5 * 60)).toBe("2 h 05");
  });

  it("ligne sous le statut (maquette A7)", () => {
    const now = new Date("2026-11-12T13:45:00Z");
    const base = {
      initiated_at: "2026-11-12T13:31:00Z",
      confirmed_at: null,
      failure_reason: null,
      pin_entered: true,
    };
    expect(statusNote({ ...base, status: "en_attente" }, now)).toBe(
      "PIN saisi, débit non confirmé · depuis 14 min",
    );
    expect(statusNote({ ...base, status: "en_attente", pin_entered: false }, now)).toBe(
      "Code PIN pas encore saisi · depuis 14 min",
    );
    expect(
      statusNote({ ...base, status: "reussie", confirmed_at: "2026-11-12T13:31:41Z" }, now),
    ).toBe("confirmée en 41 s");
    expect(
      statusNote({ ...base, status: "echouee", failure_reason: "Solde insuffisant" }, now),
    ).toBe("Solde insuffisant");
  });

  it("rapprochement : valeurs et concordance ; « Jamais vérifiée » sans vérification", () => {
    const plain = (text: string | null) => text?.replace(/\s/g, " ");
    expect(plain(comparisonValue({ field: "amount" }, "38575", "operator"))).toBe("38 575 FCFA");
    expect(comparisonValue({ field: "status" }, "en_attente", "elecpay")).toBe("En attente");
    expect(comparisonValue({ field: "status" }, "pin_entered", "operator")).toBe(
      "PIN saisi, débit non confirmé",
    );
    expect(concordance({ field: "amount", matches: null }, false)).toEqual({
      text: "Jamais vérifiée",
      tone: "muted",
    });
    expect(concordance({ field: "amount", matches: true }, true).text).toBe("Identique");
    expect(concordance({ field: "provider_ref", matches: true }, true).text).toBe("Liée");
    expect(concordance({ field: "status", matches: false }, true)).toEqual({
      text: "À vérifier",
      tone: "error",
    });
    expect(concordance({ field: "phone_number", matches: null }, true).text).toBe("Non indiqué");
  });

  it("chronologie : codes traduits, textes de l’API gardés", () => {
    expect(timelineDetail("admin_recheck")).toBe("vérification relancée par l’équipe");
    expect(timelineDetail("conflict")).toBe("réponse contradictoire (à rapprocher)");
    expect(timelineDetail("Solde insuffisant")).toBe("Solde insuffisant");
    expect(timelineDetail(null)).toBeNull();
  });

  it("relecture automatique (DA2.3) : toutes les 10 s seulement en attente", () => {
    expect(detailRefetchInterval({ status: "en_attente" })).toBe(10_000);
    expect(detailRefetchInterval({ status: "reussie" })).toBe(false);
    expect(detailRefetchInterval(undefined)).toBe(false);
  });
});

describe("liste des transactions (A7)", () => {
  const asked: URL[] = [];
  beforeEach(() => {
    asked.length = 0;
    // Après le cadre (qui lit aussi cette route pour sa pastille) : le dernier déclaré répond.
    server.use(...session("support"));
    server.use(
      http.get(apiUrl("/admin/transactions"), ({ request }) => {
        asked.push(new URL(request.url));
        return HttpResponse.json({
          items: [
            transactionRow(4815),
            transactionRow(4814, {
              status: "echouee",
              failure_reason: "Solde insuffisant",
              operator: "airtel",
              operator_label: "Airtel Money",
              phone_number: "+242 05 *** ** 92",
              to_reconcile: true,
              open_dispute: true,
            }),
            transactionRow(4812, {
              status: "reussie",
              initiated_at: "2026-11-12T13:31:00Z",
              confirmed_at: "2026-11-12T13:31:41Z",
            }),
          ],
          total: 3,
          page: 1,
          size: 20,
          today: {
            day: "2026-11-12",
            collected: 412760,
            succeeded: 34,
            failed: 4,
            pending: 4,
            average_confirmation_seconds: 38,
            to_reconcile: 2,
            open_disputes: 1,
          },
        });
      }),
    );
  });

  it("indicateurs du jour, numéros masqués, motifs, liens vers le détail ; aucun champ de montant ; axe", async () => {
    const { container } = renderInShell(<TransactionsScreen />);
    const table = await screen.findByRole("table", { name: "Transactions" });
    expect(await within(table).findByRole("link", { name: "TX-00004815" })).toHaveAttribute(
      "href",
      "/transactions/4815",
    );
    const kpis = screen.getByRole("region", { name: "Indicateurs du 12 nov." });
    const plain = (element: HTMLElement) => element.textContent?.replace(/\s/g, " ");
    expect(plain(kpis)).toContain("Encaissé aujourd’hui412 760 FCFA");
    expect(plain(kpis)).toContain("Délai moyen de confirmation38 s");
    expect(within(kpis).getByRole("link", { name: /En attente/ })).toHaveAttribute(
      "href",
      "/transactions?status=en_attente",
    );
    expect(within(table).getByText("PIN saisi, débit non confirmé · depuis 14 min")).toBeVisible();
    expect(within(table).getByText("Solde insuffisant")).toBeVisible();
    expect(within(table).getByText("confirmée en 41 s")).toBeVisible();
    expect(within(table).getByText("À rapprocher")).toBeVisible();
    expect(within(table).getByText("Litige ouvert")).toBeVisible();
    expect(within(table).getAllByText(/\*\*\*/)).toHaveLength(3);
    // Les deux listes de travail montrent leur nombre.
    expect(screen.getByRole("button", { name: "À rapprocher (2)" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Litiges ouverts (1)" })).toBeVisible();
    expect(
      screen.getByText(/ne peut pas être passée en « Réussie » depuis le back-office/),
    ).toBeVisible();
    expect(screen.getByText(/opérateurs simulés en mode démo/)).toBeVisible();
    // Seuls champs : la recherche, le jour et l'opérateur (jamais un montant).
    const fields = [...container.querySelectorAll("input, textarea, select")].map(
      (field) => field.getAttribute("type") ?? field.tagName.toLowerCase(),
    );
    expect(fields).toEqual(["search", "select", "select"]);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("statut, opérateur et jour dans l’adresse", async () => {
    const today = recentDays(new Date())[0]!.value;
    navigation.search = `status=echouee&operator=airtel&day=${today}`;
    renderInShell(<TransactionsScreen />);
    await screen.findByRole("table", { name: "Transactions" });
    await waitFor(() =>
      expect(asked.some((url) => url.searchParams.get("size") === "20")).toBe(true),
    );
    const list = asked.find((url) => url.searchParams.get("size") === "20")!;
    expect(list.searchParams.get("status")).toBe("echouee");
    expect(list.searchParams.get("operator")).toBe("airtel");
    expect(list.searchParams.get("day")).toBe(today);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Réussies" }));
    expect(navigation.replace).toHaveBeenLastCalledWith(
      `/transactions?status=reussie&operator=airtel&day=${today}`,
      { scroll: false },
    );
    await user.selectOptions(screen.getByLabelText("Opérateur"), "");
    expect(navigation.replace).toHaveBeenLastCalledWith(
      `/transactions?status=reussie&day=${today}`,
      { scroll: false },
    );
  });

  it("jour ou statut inconnu dans l’adresse : ignoré", async () => {
    navigation.search = "status=marquee_payee&day=2020-01-01&operator=orange";
    renderInShell(<TransactionsScreen />);
    await screen.findByRole("table", { name: "Transactions" });
    await waitFor(() =>
      expect(asked.some((url) => url.searchParams.get("size") === "20")).toBe(true),
    );
    const list = asked.find((url) => url.searchParams.get("size") === "20")!;
    expect(list.searchParams.get("status")).toBeNull();
    expect(list.searchParams.get("day")).toBeNull();
    expect(list.searchParams.get("operator")).toBeNull();
  });
});
