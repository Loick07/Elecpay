// Réponse type de `GET /admin/stats` (tableau de bord, A9), typée par le contrat : un point
// « À surveiller » de chaque sorte, pour vérifier que chacun ouvre le bon écran.
import type { components } from "@/lib/api/schema";

const days = Array.from({ length: 30 }, (_, index) => {
  const day = new Date(Date.UTC(2026, 10, 1 + index));
  return {
    day: day.toISOString().slice(0, 10),
    amount: index === 21 ? 640_000 : 200_000 + index * 1_000,
    payments: index === 21 ? 22 : 8,
  };
});

export const STATS: components["schemas"]["AdminStats"] = {
  generated_at: "2026-11-30T13:45:00Z",
  demo: true,
  month_label: "Novembre 2026",
  collected_this_month: {
    amount: 8_942_300,
    payments: 312,
    previous_month_same_point: 8_280_000,
    change_percent: 8.0,
  },
  unpaid_bills: { count: 214, amount: 6_133_500, overdue_count: 37 },
  failure_rate_7_days: {
    rate_percent: 3.2,
    finished: 250,
    not_completed: 8,
    previous_rate_percent: 3.6,
    change_points: -0.4,
  },
  pending_transactions: { count: 4, older_than_10_minutes: 1 },
  collections_30_days: {
    total: days.reduce((sum, day) => sum + day.amount, 0),
    payments: days.reduce((sum, day) => sum + day.payments, 0),
    days,
  },
  latest_bills: {
    period_start: "2026-09-01",
    period_label: "Sept.-Oct. 2026",
    issued: 1380,
    issued_on: "2026-11-03",
    by_status: [
      { status: "paid", count: 1163, percent: 84.3 },
      { status: "unpaid", count: 177, percent: 12.8 },
      { status: "pending_payment", count: 0, percent: 0 },
      { status: "overdue", count: 37, percent: 2.7 },
      { status: "cancelled", count: 3, percent: 0.2 },
    ],
  },
  watchlist: [
    {
      kind: "stuck_payment",
      title: "Paiement en attente depuis 14 min",
      detail:
        "TX-00004815 · Prisca Loemba · 38 575 FCFA · MTN MoMo · PIN saisi, débit non confirmé",
      entity_type: "payment_transaction",
      entity_id: 4815,
    },
    {
      kind: "repeated_failures",
      title: "2 paiements échoués aujourd'hui",
      detail: "Junior Ibara · Airtel Money · solde insuffisant",
      entity_type: "user",
      entity_id: 391,
    },
    {
      kind: "reading_anomalies",
      title: "3 relevés anormaux",
      detail: "Index en baisse sur le compteur 0219-7741 · 2 relevés manquants",
      entity_type: "meter",
      entity_id: 7,
    },
    {
      kind: "long_overdue",
      title: "12 factures en retard depuis plus de 30 jours",
      detail: "Total 372 410 FCFA · rappel automatique tous les 7 jours",
      entity_type: null,
      entity_id: null,
    },
    {
      kind: "unissued_bills",
      title: "1 facture non émise",
      detail: "Compteur 0412-8833 : relevé de fin de période manquant",
      entity_type: "meter",
      entity_id: 3,
    },
    {
      kind: "failed_emails",
      title: "1 e-mail de reçu non envoyé",
      detail: "Service d'envoi en échec · a***@example.com",
      entity_type: "user",
      entity_id: 105,
    },
  ],
  team_activity: [
    {
      at: "2026-11-30T13:40:00Z",
      actor_id: 2,
      actor_name: "Christelle Mabiala",
      actor_role: "admin",
      action: "payment.recheck",
      label: "a relancé la vérification d'une transaction",
      entity_type: "payment_transaction",
      entity_id: 4815,
    },
    {
      at: "2026-11-29T15:55:00Z",
      actor_id: 1,
      actor_name: "Serge Bouanga",
      actor_role: "super_admin",
      action: "team.role",
      label: "a changé un rôle",
      entity_type: "user",
      entity_id: 9,
    },
  ],
};
