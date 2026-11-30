"use client";

// Écran A4 « Compteurs » (maquette `Compteurs.dc.html`) : relevés reçus ce matin (minuit, heure de
// Brazzaville), anomalies, compteurs inactifs. Indicateurs du haut (sans filtre) : compteurs
// rattachés, relevés reçus, anomalies ouvertes (30 derniers jours), inactifs. Pastilles d'état du
// jour et recherche dans l'adresse ; tableau (compteur, foyer et titulaire, index du jour, relevé du
// jour) ; une ligne ouvre le panneau de détail À CÔTÉ (traitement des anomalies : `MeterPanel`).
// Détacher / rattacher un compteur : pas au MVP (DA6.1).
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { AdminKpi } from "@/components/admin-kpi";
import { type AdminColumn, AdminTable } from "@/components/admin-table";
import { ListWithPanel } from "@/components/detail-panel";
import { FilterChips, SearchField } from "@/components/list-filters";
import { RefreshControl } from "@/components/refresh-control";
import { StatusBadge } from "@/components/status-badge";
import { api, unwrap } from "@/lib/api/client";
import { useHealth } from "@/lib/api/health";
import type { components } from "@/lib/api/schema";
import { calendarDate, formatDayMonth, formatDecimal } from "@/lib/format";
import { PAGE_SIZE, useListParams } from "@/lib/list-params";

import { TeamPage } from "../shell/team-page";
import {
  indexText,
  METER_FILTERS,
  metersKeys,
  openAnomaliesText,
  TODAY_STATUSES,
} from "./meter-labels";
import { MeterPanel } from "./meter-panel";

type Row = components["schemas"]["AdminMeterRow"];
type TodayStatus = components["schemas"]["TodayStatus"];

const FILTERS = ["q", "today"] as const;

export function MetersScreen() {
  const { page, filters, update } = useListParams(FILTERS);
  const today = (METER_FILTERS.find((option) => option.value === filters.today)?.value ?? "") as
    "" | TodayStatus;
  // `?compteur=12` (lien « Examiner » du tableau de bord) : le panneau de ce compteur s'ouvre.
  const opened = useSearchParams().get("compteur");
  const [selected, setSelected] = useState<number | null>(() =>
    opened && /^[1-9][0-9]{0,9}$/.test(opened) ? Number(opened) : null,
  );
  const health = useHealth();
  const params = { page, q: filters.q, today };

  const meters = useQuery({
    queryKey: metersKeys.list(params),
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/admin/meters", {
          params: {
            query: { page, size: PAGE_SIZE, q: filters.q || undefined, today: today || undefined },
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });
  const counters = meters.data?.counters;
  const day = meters.data ? formatDayMonth(calendarDate(meters.data.day)) : null;
  const expected = counters ? counters.received_today + counters.missing_today : 0;

  const columns: AdminColumn<Row>[] = [
    {
      id: "reference",
      header: "Compteur",
      cell: (row) => (
        <span className="flex flex-col">
          <span className="text-ink font-mono text-xs font-medium">{row.reference}</span>
          {row.label ? <span className="text-ink-muted text-xs leading-4">{row.label}</span> : null}
        </span>
      ),
    },
    {
      id: "household",
      header: "Foyer · titulaire",
      cell: (row) => (
        <span className="flex flex-col">
          <span className="text-ink font-medium">{row.household_name ?? "Compteur détaché"}</span>
          <span className="text-ink-muted text-xs leading-4">
            {[row.owner_name, row.district].filter(Boolean).join(" · ") || "aucun foyer"}
          </span>
        </span>
      ),
    },
    {
      id: "index",
      header: "Index du jour",
      cell: (row) => indexText(row.today_index_wh) ?? "—",
      align: "right",
    },
    {
      id: "today",
      header: "Relevé du jour",
      cell: (row) => {
        const open = openAnomaliesText(row.open_anomalies);
        return (
          <span className="flex flex-col items-start gap-1">
            <StatusBadge status={TODAY_STATUSES[row.today_status]} />
            {open ? <span className="text-ink-muted text-xs leading-4">{open}</span> : null}
          </span>
        );
      },
    },
  ];

  return (
    <TeamPage
      title="Compteurs"
      description={`Relevés reçus ${day ? `ce matin (${day})` : "ce matin"} à minuit, heure de Brazzaville · source : ${
        health.data?.demo_mode ? "simulateur en mode démo (E²C à brancher)" : "E²C"
      }`}
      actions={
        <RefreshControl
          updatedAt={meters.dataUpdatedAt}
          refreshing={meters.isFetching}
          onRefresh={() => void meters.refetch()}
        />
      }
    >
      <section aria-label="Compteurs du jour" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AdminKpi
          label="Compteurs rattachés"
          value={counters ? formatDecimal(counters.attached, 0) : "—"}
        />
        <AdminKpi
          label="Relevés reçus aujourd’hui"
          value={
            counters ? (
              <>
                {formatDecimal(counters.received_today, 0)}
                <span className="text-ink-muted text-[13px] font-medium">
                  {" "}
                  / {formatDecimal(expected, 0)}
                </span>
              </>
            ) : (
              "—"
            )
          }
          delta={
            counters && counters.missing_today > 0
              ? {
                  text: `${counters.missing_today} ${counters.missing_today > 1 ? "manquants" : "manquant"}`,
                  tone: "warning",
                }
              : { text: "tous les relevés attendus", tone: "neutral" }
          }
          href={counters && counters.missing_today > 0 ? "/compteurs?today=missing" : undefined}
        />
        <AdminKpi
          label="Anomalies ouvertes"
          value={counters ? formatDecimal(counters.open_anomalies, 0) : "—"}
          delta={{
            text: [
              "30 derniers jours",
              counters && counters.control_requested > 0
                ? `${counters.control_requested} contrôle${counters.control_requested > 1 ? "s" : ""} demandé${counters.control_requested > 1 ? "s" : ""}`
                : null,
            ]
              .filter(Boolean)
              .join(" · "),
            tone: counters && counters.open_anomalies > 0 ? "warning" : "neutral",
          }}
        />
        <AdminKpi
          label="Inactifs"
          value={counters ? formatDecimal(counters.inactive, 0) : "—"}
          delta={{ text: "suspendus, résiliés ou détachés", tone: "neutral" }}
          href="/compteurs?today=inactive"
        />
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <FilterChips
          label="Filtrer les compteurs"
          options={METER_FILTERS}
          value={today}
          onChange={(value) => {
            setSelected(null);
            update({ today: value });
          }}
        />
        <SearchField
          label="Rechercher un compteur"
          placeholder="Référence, N° client, foyer ou titulaire"
          value={filters.q}
          onSearch={(q) => update({ q })}
        />
      </div>

      <ListWithPanel
        list={
          <AdminTable<Row>
            label="Compteurs"
            columns={columns}
            rows={meters.data?.items}
            rowKey={(row) => String(row.id)}
            onOpen={(row) => setSelected(row.id)}
            selectedKey={selected ? String(selected) : null}
            loading={meters.isPending}
            refetching={meters.isFetching && !meters.isPending}
            error={meters.error}
            onRetry={() => void meters.refetch()}
            empty={{
              title: "Aucun compteur ne correspond à ces filtres.",
              description: "Essayez un autre état du jour ou une autre recherche.",
            }}
            pagination={
              meters.data
                ? {
                    page,
                    size: PAGE_SIZE,
                    total: meters.data.total,
                    onPageChange: (next) => update({ page: next }),
                  }
                : undefined
            }
          />
        }
        panel={
          selected !== null ? (
            <MeterPanel key={selected} meterId={selected} onClose={() => setSelected(null)} />
          ) : undefined
        }
      />
    </TeamPage>
  );
}
