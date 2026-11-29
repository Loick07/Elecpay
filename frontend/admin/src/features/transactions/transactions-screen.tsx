"use client";

// Écran A7 « Transactions » (maquette `Transactions.dc.html`) : paiements Mobile Money. Indicateurs
// du jour (encaissé, réussies, échouées, en attente, délai moyen de confirmation), pastilles de statut
// (plus « À rapprocher » et « Litiges ouverts »), jour, opérateur, recherche ; tableau (référence,
// heure, payeur et facture, montant, opérateur et numéro TOUJOURS masqué par l'API, statut avec le
// motif d'échec). Une ligne ouvre le détail et le rapprochement (A8). Les statuts viennent uniquement
// des opérateurs : aucune transaction ne passe « Réussie » depuis le back-office.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useId } from "react";

import { AdminKpi } from "@/components/admin-kpi";
import { type AdminColumn, AdminTable } from "@/components/admin-table";
import { FilterChips, SearchField } from "@/components/list-filters";
import { RefreshControl } from "@/components/refresh-control";
import { StatusBadge } from "@/components/status-badge";
import { api, unwrap } from "@/lib/api/client";
import { useHealth } from "@/lib/api/health";
import type { components } from "@/lib/api/schema";
import {
  calendarDate,
  formatDateTime,
  formatDayMonth,
  formatDecimal,
  formatFcfa,
  formatFcfaValue,
  formatPhone,
} from "@/lib/format";
import { PAGE_SIZE, useListParams } from "@/lib/list-params";
import { transactionStatus } from "@/lib/status/statuses";

import { TeamPage } from "../shell/team-page";
import { OPERATOR_LABELS } from "../users/user-labels";
import {
  durationText,
  OPERATOR_FILTERS,
  recentDays,
  statusNote,
  TRANSACTION_FILTERS,
  transactionsKeys,
} from "./transaction-labels";

type Row = components["schemas"]["AdminTransactionRow"];
type Filter = components["schemas"]["TransactionFilter"];
type Operator = components["schemas"]["MobileOperator"];

const FILTERS = ["q", "status", "operator", "day"] as const;

const selectClasses =
  "text-admin-body text-ink border-line bg-surface-1 min-h-10 rounded-[10px] border px-3";

export function TransactionsScreen() {
  const { page, filters, update } = useListParams(FILTERS);
  const status = (TRANSACTION_FILTERS.find((option) => option.value === filters.status)?.value ??
    "") as "" | Filter;
  const operator = (OPERATOR_FILTERS.find((option) => option.value === filters.operator)?.value ??
    "") as "" | Operator;
  const now = new Date();
  const days = recentDays(now);
  const day = days.some((option) => option.value === filters.day) ? filters.day : "";
  const dayId = useId();
  const operatorId = useId();
  const health = useHealth();
  const params = { page, q: filters.q, status, operator, day };

  const transactions = useQuery({
    queryKey: transactionsKeys.list(params),
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/admin/transactions", {
          params: {
            query: {
              page,
              size: PAGE_SIZE,
              q: filters.q || undefined,
              status: status || undefined,
              operator: operator || undefined,
              day: day || undefined,
            },
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });
  const today = transactions.data?.today;
  const todayValue = today?.day ?? days[0]?.value ?? "";

  // Les deux listes de travail montrent leur nombre (indicateurs de la réponse).
  const chipOptions = TRANSACTION_FILTERS.map((option) => {
    const count =
      option.value === "to_reconcile"
        ? today?.to_reconcile
        : option.value === "open_dispute"
          ? today?.open_disputes
          : undefined;
    return count ? { ...option, label: `${option.label} (${count})` } : option;
  });

  const columns: AdminColumn<Row>[] = [
    {
      id: "reference",
      header: "Référence",
      cell: (row) => <span className="text-ink font-mono font-medium">{row.reference}</span>,
    },
    {
      id: "time",
      header: "Heure",
      cell: (row) => (
        <span className="text-ink-muted">{formatDateTime(row.initiated_at, now)}</span>
      ),
    },
    {
      id: "payer",
      header: "Payeur · facture",
      cell: (row) => (
        <span className="flex flex-col">
          <span className="text-ink font-medium">{row.payer_name}</span>
          <span className="text-ink-muted font-mono text-xs leading-4">{row.bill_reference}</span>
        </span>
      ),
    },
    {
      id: "amount",
      header: "Montant",
      cell: (row) => <span className="font-semibold">{formatFcfa(row.amount)}</span>,
      align: "right",
    },
    {
      id: "operator",
      header: "Opérateur · numéro",
      cell: (row) => (
        <span className="whitespace-nowrap">
          {OPERATOR_LABELS[row.operator] ?? row.operator_label} · {formatPhone(row.phone_number)}
        </span>
      ),
    },
    {
      id: "status",
      header: "Statut",
      cell: (row) => {
        const note = statusNote(row, now);
        return (
          <span className="flex flex-col items-start gap-1">
            <StatusBadge status={transactionStatus(row.status)} />
            {note ? <span className="text-ink-muted text-xs leading-4">{note}</span> : null}
            {row.to_reconcile ? (
              <span className="text-warning-text text-xs leading-4 font-medium">À rapprocher</span>
            ) : null}
            {row.open_dispute ? (
              <span className="text-warning-text text-xs leading-4 font-medium">Litige ouvert</span>
            ) : null}
          </span>
        );
      },
    },
  ];

  return (
    <TeamPage
      title="Transactions"
      description={
        health.data?.demo_mode
          ? "Paiements Mobile Money · opérateurs simulés en mode démo (MTN MoMo et Airtel Money à brancher), aucun débit réel"
          : "Paiements Mobile Money · MTN MoMo et Airtel Money"
      }
      actions={
        <RefreshControl
          updatedAt={transactions.dataUpdatedAt}
          refreshing={transactions.isFetching}
          onRefresh={() => void transactions.refetch()}
        />
      }
    >
      <section
        aria-label={
          today
            ? `Indicateurs du ${formatDayMonth(calendarDate(today.day))}`
            : "Indicateurs du jour"
        }
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5"
      >
        <AdminKpi
          label="Encaissé aujourd’hui"
          value={today ? formatFcfaValue(today.collected) : "—"}
          unit="FCFA"
        />
        <AdminKpi
          label="Réussies"
          value={today ? formatDecimal(today.succeeded, 0) : "—"}
          delta={{ text: "confirmées aujourd’hui", tone: "neutral" }}
          href={`/transactions?status=reussie&day=${todayValue}`}
        />
        <AdminKpi
          label="Échouées"
          value={today ? formatDecimal(today.failed, 0) : "—"}
          delta={{ text: "échouées ou expirées, lancées aujourd’hui", tone: "neutral" }}
        />
        <AdminKpi
          label="En attente"
          value={today ? formatDecimal(today.pending, 0) : "—"}
          delta={
            today && today.pending > 0
              ? { text: "en ce moment, tous jours confondus", tone: "warning" }
              : { text: "en ce moment", tone: "neutral" }
          }
          href="/transactions?status=en_attente"
        />
        <AdminKpi
          label="Délai moyen de confirmation"
          value={
            today?.average_confirmation_seconds != null
              ? durationText(today.average_confirmation_seconds)
              : "—"
          }
          delta={
            today && today.average_confirmation_seconds == null
              ? { text: "aucun paiement confirmé aujourd’hui", tone: "neutral" }
              : { text: "de la demande à la confirmation", tone: "neutral" }
          }
        />
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <FilterChips
          label="Filtrer par statut"
          options={chipOptions}
          value={status}
          onChange={(value) => update({ status: value })}
        />
        <SearchField
          label="Rechercher une transaction"
          placeholder="Référence TX, référence opérateur, numéro, facture ou payeur"
          value={filters.q}
          onSearch={(q) => update({ q })}
        />
        <div className="flex items-center gap-2">
          <label htmlFor={dayId} className="text-admin-label text-ink-muted">
            Jour
          </label>
          <select
            id={dayId}
            value={day}
            onChange={(event) => update({ day: event.target.value })}
            className={selectClasses}
          >
            <option value="">Tous les jours</option>
            {days.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor={operatorId} className="text-admin-label text-ink-muted">
            Opérateur
          </label>
          <select
            id={operatorId}
            value={operator}
            onChange={(event) => update({ operator: event.target.value })}
            className={selectClasses}
          >
            {OPERATOR_FILTERS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <AdminTable<Row>
        label="Transactions"
        columns={columns}
        rows={transactions.data?.items}
        rowKey={(row) => String(row.id)}
        rowHref={(row) => `/transactions/${row.id}`}
        loading={transactions.isPending}
        refetching={transactions.isFetching && !transactions.isPending}
        error={transactions.error}
        onRetry={() => void transactions.refetch()}
        empty={{
          title: "Aucune transaction ne correspond à ces filtres.",
          description: "Essayez un autre statut, un autre jour ou une autre recherche.",
        }}
        pagination={
          transactions.data
            ? {
                page,
                size: PAGE_SIZE,
                total: transactions.data.total,
                onPageChange: (next) => update({ page: next }),
              }
            : undefined
        }
      />
      <p className="text-ink-muted text-[13px] leading-5">
        Les statuts viennent uniquement des opérateurs. Une transaction ne peut pas être passée en «
        Réussie » depuis le back-office.
      </p>
    </TeamPage>
  );
}
