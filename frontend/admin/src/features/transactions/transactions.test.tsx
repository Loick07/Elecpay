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
import {
  comparisonValue,
  concordance,
  detailRefetchInterval,
  durationText,
  recentDays,
  statusNote,
  timelineDetail,
} from "./transaction-labels";
import { TransactionDetail } from "./transaction-detail";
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

function detail(overrides: Record<string, unknown> = {}) {
  return {
    ...transactionRow(4815),
    provider: "simulated",
    provider_ref: "SIM-7F3C1E9A52B4D001",
    idempotency_key: "7f3c1e9a-52b4-4d0e-9c1a-1b2c3d4e5f60",
    pin_entered_at: minutesAgo(13),
    expires_at: minutesAgo(4),
    bill_lock: {
      bill_id: 96,
      bill_reference: "20261103000096",
      bill_status: "pending_payment",
      amount_total: 38575,
      locked_by_this_transaction: true,
    },
    operator_view: null,
    comparison: [
      { field: "amount", label: "Montant (FCFA)", elecpay: "38575", operator: null, matches: null },
      {
        field: "phone_number",
        label: "Numéro débité",
        elecpay: "+242 06 *** ** 45",
        operator: null,
        matches: null,
      },
      {
        field: "provider_ref",
        label: "Référence opérateur",
        elecpay: "SIM-7F3C1E9A52B4D001",
        operator: null,
        matches: null,
      },
      { field: "status", label: "Statut", elecpay: "en_attente", operator: null, matches: null },
    ],
    anomalies: [],
    timeline: [
      {
        at: minutesAgo(14),
        action: "payment.requested",
        label: "Demande de débit envoyée à l'opérateur",
        actor_name: null,
        detail: "MTN MoMo · +242 06 *** ** 45 · expire à 13:41 UTC sans code PIN",
      },
      {
        at: minutesAgo(13),
        action: "payment.pin_entered",
        label: "Code PIN saisi par le payeur",
        actor_name: null,
        detail: null,
      },
    ],
    disputes: [],
    can_recheck: true,
    can_open_dispute: true,
    ...overrides,
  };
}

const checkedView = {
  checked_at: minutesAgo(1),
  checked_by: "Admin Démo",
  state: "succeeded",
  provider_ref: "SIM-7F3C1E9A52B4D001",
  amount: 38575,
  failure_reason: null,
};

const reconciled = [
  { field: "amount", label: "Montant (FCFA)", elecpay: "38575", operator: "38575", matches: true },
  {
    field: "phone_number",
    label: "Numéro débité",
    elecpay: "+242 06 *** ** 45",
    operator: null,
    matches: null,
  },
  {
    field: "provider_ref",
    label: "Référence opérateur",
    elecpay: "SIM-7F3C1E9A52B4D001",
    operator: "SIM-7F3C1E9A52B4D001",
    matches: true,
  },
  { field: "status", label: "Statut", elecpay: "reussie", operator: "succeeded", matches: true },
];

/** Aucun bouton ni lien qui ferait passer un paiement à « payé » à la main. */
function expectNoManualSuccess() {
  expect(
    screen.queryByRole("button", {
      name: /marquer|forcer|valider le paiement|confirmer le paiement/i,
    }),
  ).toBeNull();
  expect(screen.queryByRole("link", { name: /marquer|forcer/i })).toBeNull();
}

describe("détail et rapprochement (A8)", () => {
  const detailHandler = (data: Record<string, unknown>) =>
    http.get(apiUrl("/admin/transactions/4815"), () => HttpResponse.json(data));

  it("support : rapprochement « Jamais vérifiée », chronologie, clé, verrou ; aucune action ; axe", async () => {
    server.use(...session("support"));
    server.use(detailHandler(detail()));
    const { container } = renderInShell(<TransactionDetail id={4815} />);
    expect(await screen.findByRole("heading", { level: 1, name: /MTN MoMo · / })).toBeVisible();
    const comparison = screen.getByRole("region", { name: "Rapprochement ElecPay ↔ opérateur" });
    expect(within(comparison).getByText(/Jamais vérifiée par l’équipe/)).toBeVisible();
    expect(within(comparison).getAllByText("Jamais vérifiée")).toHaveLength(4);
    // Le tableau de comparaison défile sur un petit écran : atteignable au clavier (revue A10.1).
    expect(
      within(comparison).getByRole("region", { name: "Comparaison ElecPay et opérateur" }),
    ).toHaveAttribute("tabindex", "0");
    const timeline = screen.getByRole("complementary", { name: "Chronologie" });
    expect(within(timeline).getByText("Demande de débit envoyée à l'opérateur")).toBeVisible();
    expect(within(timeline).getByText("Code PIN saisi par le payeur")).toBeVisible();
    // Expiration à l'heure de Brazzaville, comme toutes les autres heures (jamais « UTC »).
    expect(within(timeline).getByText(/expire à \d{2}:\d{2} sans code PIN$/)).toBeVisible();
    expect(within(timeline).queryByText(/UTC/)).toBeNull();
    expect(within(timeline).getByText("7f3c1e9a-52b4-4d0e-9c1a-1b2c3d4e5f60")).toBeVisible();
    expect(within(timeline).getByText(/verrouillée pendant la transaction/)).toBeVisible();
    expect(screen.getByText(/Opérateur simulé \(mode démo\)/)).toBeVisible();
    expect(screen.getByText(/relue automatiquement toutes les 10 s/)).toBeVisible();
    // Support : ni relance, ni litige ; jamais « Marquer comme payée ».
    expect(screen.queryByRole("button", { name: /Relancer la vérification/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ouvrir un litige" })).toBeNull();
    expect(screen.getByText(/transmettez à un administrateur/, { selector: "span" })).toBeVisible();
    expectNoManualSuccess();
    expect(container.querySelectorAll("input, textarea, select")).toHaveLength(0);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("admin : relance → l’opérateur confirme ; avis, lien vers la facture, détail relu ; aucun « marquer »", async () => {
    let rechecked = false;
    let rechecks = 0;
    server.use(...session("admin"));
    server.use(
      http.get(apiUrl("/admin/transactions/4815"), () =>
        HttpResponse.json(
          rechecked
            ? detail({
                status: "reussie",
                confirmed_at: minutesAgo(0),
                operator_view: checkedView,
                comparison: reconciled,
                bill_lock: {
                  ...detail().bill_lock,
                  bill_status: "paid",
                  locked_by_this_transaction: false,
                },
              })
            : detail(),
        ),
      ),
      http.post(apiUrl("/admin/transactions/4815/recheck"), () => {
        rechecks += 1;
        rechecked = true;
        return HttpResponse.json({
          transaction_id: 4815,
          status_before: "en_attente",
          status_after: "reussie",
          operator_state: "succeeded",
          outcome: "succeeded",
          message: "L'opérateur a confirmé le débit : paiement réussi, facture payée, reçu émis.",
        });
      }),
    );
    renderInShell(<TransactionDetail id={4815} />);
    expectNoManualSuccess();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "Relancer la vérification auprès de l’opérateur" }),
    );
    expect(
      await screen.findByText(/L'opérateur a confirmé le débit : paiement réussi/),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Voir la facture N° 20261103000096" })).toHaveAttribute(
      "href",
      "/factures/96",
    );
    const comparison = screen.getByRole("region", { name: "Rapprochement ElecPay ↔ opérateur" });
    expect(await within(comparison).findByText("Rapprochée")).toBeVisible();
    expect(within(comparison).getByText("Liée")).toBeVisible();
    expect(
      within(comparison).getByText(/Dernière vérification le .* par Admin Démo/),
    ).toBeVisible();
    expect(rechecks).toBe(1);
    expectNoManualSuccess();
  });

  it("admin : opérateur injoignable (503) : rien n’est modifié, réessayer plus tard, référence", async () => {
    server.use(...session("admin"));
    server.use(
      detailHandler(detail()),
      http.post(apiUrl("/admin/transactions/4815/recheck"), () =>
        apiError(
          503,
          "PAYMENT_PROVIDER_UNAVAILABLE",
          "Le service de paiement ne répond pas. Réessayez dans quelques instants.",
          { requestId: "ref-op-503" },
        ),
      ),
    );
    renderInShell(<TransactionDetail id={4815} />);
    await userEvent.setup().click(
      await screen.findByRole("button", {
        name: "Relancer la vérification auprès de l’opérateur",
      }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "MTN MoMo ne répond pas : rien n’a été modifié. Réessayez plus tard.",
    );
    expect(alert).toHaveTextContent("Référence : ref-op-503");
    expect(screen.getByRole("button", { name: /Relancer la vérification/ })).toBeEnabled();
  });

  it("admin : réponse contradictoire : avis « rien n’est modifié », à rapprocher, anomalies listées", async () => {
    let rechecked = false;
    server.use(...session("admin"));
    server.use(
      http.get(apiUrl("/admin/transactions/4815"), () =>
        HttpResponse.json(
          detail({
            status: "echouee",
            failure_reason: "Solde insuffisant",
            to_reconcile: rechecked,
            operator_view: rechecked ? checkedView : null,
            anomalies: rechecked
              ? [
                  {
                    at: minutesAgo(0),
                    action: "payment.provider_conflict",
                    label: "réponse contradictoire de l'opérateur (à rapprocher)",
                    detail: {},
                  },
                ]
              : [],
          }),
        ),
      ),
      http.post(apiUrl("/admin/transactions/4815/recheck"), () => {
        rechecked = true;
        return HttpResponse.json({
          transaction_id: 4815,
          status_before: "echouee",
          status_after: "echouee",
          operator_state: "succeeded",
          outcome: "conflict",
          message: "Réponse contradictoire avec ElecPay : rien n'est modifié, anomalie signalée.",
        });
      }),
    );
    renderInShell(<TransactionDetail id={4815} />);
    expect(
      await screen.findByText("Motif donné par l’opérateur : Solde insuffisant"),
    ).toBeVisible();
    await userEvent.setup().click(
      await screen.findByRole("button", {
        name: "Relancer la vérification auprès de l’opérateur",
      }),
    );
    expect(await screen.findByText(/Réponse contradictoire avec ElecPay/)).toBeVisible();
    expect(await screen.findByText(/À rapprocher : anomalie signalée/)).toBeVisible();
    expect(
      screen.getByText(/Réponse contradictoire de l'opérateur \(à rapprocher\) ·/),
    ).toBeVisible();
  });

  it("sans référence chez l’opérateur : pas de relance, la raison est dite", async () => {
    server.use(...session("admin"));
    server.use(
      detailHandler(
        detail({
          status: "echouee",
          provider_ref: null,
          failure_reason: "Le service de paiement ne répond pas.",
          can_recheck: false,
        }),
      ),
    );
    renderInShell(<TransactionDetail id={4815} />);
    expect(await screen.findByText(/La demande n’a jamais atteint l’opérateur/)).toBeVisible();
    expect(screen.queryByRole("button", { name: /Relancer la vérification/ })).toBeNull();
  });

  it("litige : ouvrir (motif court refusé, référence du SMS), puis clore avec la conclusion", async () => {
    const sent: { path: string; body: unknown }[] = [];
    let state: "none" | "open" | "closed" = "none";
    const dispute = {
      id: 7,
      status: "open",
      reason: "Le client affirme avoir été débité",
      customer_reference: "MP261112.1431.C77812",
      opened_by: "Admin Démo",
      opened_at: minutesAgo(2),
      resolution: null,
      resolution_note: null,
      resolved_by: null,
      resolved_at: null,
    };
    const closed = {
      ...dispute,
      status: "closed",
      resolution: "no_debit",
      resolution_note: "MTN confirme : aucun débit",
      resolved_by: "Admin Démo",
      resolved_at: minutesAgo(1),
    };
    server.use(...session("admin"));
    server.use(
      http.get(apiUrl("/admin/transactions/4815"), () =>
        HttpResponse.json(
          detail({
            status: "echouee",
            failure_reason: "Solde insuffisant",
            open_dispute: state === "open",
            can_open_dispute: state !== "open",
            disputes: state === "none" ? [] : [state === "open" ? dispute : closed],
          }),
        ),
      ),
      http.post(apiUrl("/admin/transactions/4815/disputes"), async ({ request }) => {
        sent.push({ path: "open", body: await request.json() });
        state = "open";
        return HttpResponse.json(dispute, { status: 201 });
      }),
      http.post(apiUrl("/admin/transactions/4815/disputes/7/close"), async ({ request }) => {
        sent.push({ path: "close", body: await request.json() });
        state = "closed";
        return HttpResponse.json(closed);
      }),
    );
    const { container } = renderInShell(<TransactionDetail id={4815} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Ouvrir un litige" }));
    const openDialog = await screen.findByRole("alertdialog", {
      name: "Ouvrir un litige sur TX-00004815 ?",
    });
    expect(within(openDialog).getByLabelText("Motif (obligatoire)")).toHaveFocus();
    await user.type(within(openDialog).getByLabelText("Motif (obligatoire)"), "Débité");
    await user.type(within(openDialog).getByLabelText(/Référence du SMS/), "MP");
    await user.click(within(openDialog).getByRole("button", { name: "Ouvrir le litige" }));
    expect(
      await within(openDialog).findByText("Motif trop court : 10 caractères minimum."),
    ).toBeVisible();
    expect(
      within(openDialog).getByText("Référence trop courte : 3 caractères minimum."),
    ).toBeVisible();
    expect(await axeViolations(container.ownerDocument.body)).toEqual([]);
    expect(sent).toEqual([]);
    await user.clear(within(openDialog).getByLabelText("Motif (obligatoire)"));
    await user.type(
      within(openDialog).getByLabelText("Motif (obligatoire)"),
      "Le client affirme avoir été débité",
    );
    await user.type(within(openDialog).getByLabelText(/Référence du SMS/), "261112.1431.C77812");
    await user.click(within(openDialog).getByRole("button", { name: "Ouvrir le litige" }));
    expect(
      await screen.findByText("Litige ouvert. La transaction et la facture ne changent pas."),
    ).toBeVisible();
    expect(sent[0]).toEqual({
      path: "open",
      body: {
        reason: "Le client affirme avoir été débité",
        customer_reference: "MP261112.1431.C77812",
      },
    });

    const litiges = screen.getByRole("region", { name: "Litiges" });
    await user.click(await within(litiges).findByRole("button", { name: "Clore le litige" }));
    const closeDialog = await screen.findByRole("alertdialog", {
      name: "Clore le litige sur TX-00004815 ?",
    });
    await user.click(within(closeDialog).getByRole("button", { name: "Clore le litige" }));
    expect(
      await within(closeDialog).findByText("Choisissez la conclusion de l’opérateur."),
    ).toBeVisible();
    await user.click(within(closeDialog).getByLabelText("Aucun débit chez l’opérateur"));
    await user.type(
      within(closeDialog).getByLabelText("Note (obligatoire)"),
      "MTN confirme : aucun débit",
    );
    await user.click(within(closeDialog).getByRole("button", { name: "Clore le litige" }));
    expect(
      await screen.findByText(
        "Litige clos. La conclusion est enregistrée, sans rien changer au paiement.",
      ),
    ).toBeVisible();
    expect(sent[1]).toEqual({
      path: "close",
      body: { resolution: "no_debit", note: "MTN confirme : aucun débit" },
    });
    expect(await within(litiges).findByText("Litige clos")).toBeVisible();
    expect(within(litiges).getByText("Aucun débit chez l’opérateur")).toBeVisible();
    expect(within(litiges).queryByRole("button", { name: "Clore le litige" })).toBeNull();
    // La transaction reste « Échouée » : un litige ne la change jamais.
    expect(screen.getAllByText("Échouée")[0]).toBeVisible();
  });

  it("litige déjà ouvert (409) : message et référence dans la fenêtre, motif gardé", async () => {
    server.use(...session("admin"));
    server.use(
      detailHandler(detail({ status: "echouee" })),
      http.post(apiUrl("/admin/transactions/4815/disputes"), () =>
        apiError(
          409,
          "TRANSACTION_ACTION_REFUSED",
          "Un litige est déjà ouvert sur cette transaction.",
          {
            requestId: "ref-litige-2",
          },
        ),
      ),
    );
    renderInShell(<TransactionDetail id={4815} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Ouvrir un litige" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.type(
      within(dialog).getByLabelText("Motif (obligatoire)"),
      "Le client affirme avoir été débité",
    );
    await user.click(within(dialog).getByRole("button", { name: "Ouvrir le litige" }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("Un litige est déjà ouvert sur cette transaction.");
    expect(alert).toHaveTextContent("Référence : ref-litige-2");
    expect(within(dialog).getByLabelText("Motif (obligatoire)")).toHaveValue(
      "Le client affirme avoir été débité",
    );
  });

  it("transaction inexistante : « Cette transaction n’existe pas »", async () => {
    server.use(...session("admin"));
    server.use(
      http.get(apiUrl("/admin/transactions/4815"), () =>
        apiError(404, "TRANSACTION_NOT_FOUND", "Transaction introuvable."),
      ),
    );
    renderInShell(<TransactionDetail id={4815} />);
    expect(await screen.findByText("Cette transaction n’existe pas")).toBeVisible();
  });
});
