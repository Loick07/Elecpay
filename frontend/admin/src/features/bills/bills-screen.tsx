"use client";

// Écran A5 « Factures » (maquette `Factures.dc.html`) : factures bimestrielles comme E²C, jamais
// supprimées. Totaux du mois d'émission (émises, facturé, encaissé, reste), mois d'émission, pastilles
// de statut, recherche (N° de facture, compteur, N° client, foyer, nom), tableau (référence, client et
// foyer, consommation, montant, échéance, statut), 20 par page, export CSV (admin, avec les filtres).
// Une ligne ouvre la fiche (A6). Aucun montant ne se saisit ici.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useId } from "react";

import { AdminKpi } from "@/components/admin-kpi";
import { type AdminColumn, AdminTable } from "@/components/admin-table";
import { ExportCsvButton } from "@/components/export-csv-button";
import { FilterChips, SearchField } from "@/components/list-filters";
import { RefreshControl } from "@/components/refresh-control";
import { StatusBadge } from "@/components/status-badge";
import { api, unwrap } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";
import {
  calendarDate,
  formatDate,
  formatDayMonth,
  formatDecimal,
  formatFcfa,
  formatFcfaValue,
  formatWhAsKwh,
} from "@/lib/format";
import { PAGE_SIZE, useListParams } from "@/lib/list-params";
import { billStatus } from "@/lib/status/statuses";

import { TeamPage } from "../shell/team-page";
import { BILL_FILTERS, billsKeys, monthLabel, recentMonths } from "./bill-labels";

type BillRow = components["schemas"]["AdminBillRow"];
type Filter = components["schemas"]["AdminBillFilter"];

const FILTERS = ["q", "status", "month"] as const;

function statusNote(bill: BillRow): string | null {
  if (bill.status === "paid" && bill.paid_at) return `le ${formatDate(bill.paid_at)}`;
  if (bill.status === "overdue" && bill.days_overdue > 0) return `depuis ${bill.days_overdue} j`;
  return null;
}

export function BillsScreen() {
  const { page, filters, update } = useListParams(FILTERS);
  const status = (BILL_FILTERS.find((option) => option.value === filters.status)?.value ?? "") as
    "" | Filter;
  const months = recentMonths(new Date());
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(filters.month) ? filters.month : "";
  const monthId = useId();
  const params = { page, q: filters.q, status, month };

  const bills = useQuery({
    queryKey: billsKeys.list(params),
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/admin/bills", {
          params: {
            query: {
              page,
              size: PAGE_SIZE,
              q: filters.q || undefined,
              status: status || undefined,
              month: month || undefined,
            },
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });
  const totals = bills.data?.totals;

  const columns: AdminColumn<BillRow>[] = [
    {
      id: "reference",
      header: "Référence",
      cell: (bill) => <span className="text-ink font-mono font-medium">{bill.reference}</span>,
    },
    {
      id: "client",
      header: "Client · foyer",
      cell: (bill) => (
        <span className="flex flex-col">
          <span className="text-ink">{bill.owner_name ?? "Compteur détaché"}</span>
          <span className="text-ink-muted text-xs leading-4">
            {bill.household_name ? `${bill.household_name} · ` : ""}
            {bill.meter_reference} · {bill.period_label}
          </span>
        </span>
      ),
    },
    {
      id: "consumption",
      header: "Consommation",
      cell: (bill) => formatWhAsKwh(bill.consumption_wh),
      align: "right",
    },
    {
      id: "amount",
      header: "Montant",
      cell: (bill) => formatFcfa(bill.amount_total),
      align: "right",
    },
    {
      id: "due",
      header: "Échéance",
      cell: (bill) => formatDayMonth(calendarDate(bill.due_date)),
    },
    {
      id: "status",
      header: "Statut",
      cell: (bill) => (
        <span className="flex items-center gap-2">
          <StatusBadge status={billStatus(bill.status)} />
          {statusNote(bill) ? (
            <span className="text-ink-muted text-xs">{statusNote(bill)}</span>
          ) : null}
        </span>
      ),
    },
  ];

  return (
    <TeamPage
      title="Factures"
      description="Factures bimestrielles comme E²C, calculées à partir des relevés et du tarif en vigueur · aucune facture n’est jamais supprimée"
      actions={
        <>
          <RefreshControl
            updatedAt={bills.dataUpdatedAt}
            refreshing={bills.isFetching}
            onRefresh={() => void bills.refetch()}
          />
          <ExportCsvButton
            path="/api/v1/admin/bills/export.csv"
            query={{
              q: filters.q || undefined,
              status: status || undefined,
              month: month || undefined,
            }}
            fallbackName="factures.csv"
          />
        </>
      }
    >
      <section
        aria-label={totals ? `Factures émises en ${monthLabel(totals.month)}` : "Totaux du mois"}
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <AdminKpi
          label={totals ? `Factures émises (${monthLabel(totals.month)})` : "Factures émises"}
          value={totals ? formatDecimal(totals.issued, 0) : "—"}
          delta={
            totals && (totals.overdue > 0 || totals.cancelled > 0)
              ? {
                  text: [
                    totals.overdue > 0 ? `dont ${totals.overdue} en retard` : null,
                    totals.cancelled > 0
                      ? `${totals.cancelled} ${totals.cancelled > 1 ? "annulées" : "annulée"} à part`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · "),
                  tone: totals.overdue > 0 ? "warning" : "neutral",
                }
              : undefined
          }
        />
        <AdminKpi
          label="Montant facturé"
          value={totals ? formatFcfaValue(totals.billed) : "—"}
          unit="FCFA"
        />
        <AdminKpi
          label="Encaissé"
          value={totals ? formatFcfaValue(totals.collected) : "—"}
          unit="FCFA"
        />
        <AdminKpi
          label="Reste à encaisser"
          value={totals ? formatFcfaValue(totals.remaining) : "—"}
          unit="FCFA"
        />
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <FilterChips
          label="Filtrer par statut"
          options={BILL_FILTERS}
          value={status}
          onChange={(value) => update({ status: value })}
        />
        <SearchField
          label="Rechercher une facture"
          placeholder="Référence, client, compteur ou N° client"
          value={filters.q}
          onSearch={(q) => update({ q })}
        />
        <div className="flex items-center gap-2">
          <label htmlFor={monthId} className="text-admin-label text-ink-muted">
            Mois d’émission
          </label>
          <select
            id={monthId}
            value={month}
            onChange={(event) => update({ month: event.target.value })}
            className="text-admin-body text-ink border-line bg-surface-1 min-h-10 rounded-[10px] border px-3"
          >
            <option value="">Tous les mois</option>
            {months.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <AdminTable<BillRow>
        label="Factures"
        columns={columns}
        rows={bills.data?.items}
        rowKey={(bill) => String(bill.id)}
        rowHref={(bill) => `/factures/${bill.id}`}
        loading={bills.isPending}
        refetching={bills.isFetching && !bills.isPending}
        error={bills.error}
        onRetry={() => void bills.refetch()}
        empty={{
          title: "Aucune facture ne correspond à ces filtres.",
          description: "Essayez un autre statut, un autre mois ou une autre recherche.",
        }}
        pagination={
          bills.data
            ? {
                page,
                size: PAGE_SIZE,
                total: bills.data.total,
                onPageChange: (next) => update({ page: next }),
              }
            : undefined
        }
      />
    </TeamPage>
  );
}
