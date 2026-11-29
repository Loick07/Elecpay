"use client";

// « Annonces envoyées » (maquette A9), plus les annonces programmées et annulées : date, annonce,
// destinataires, taux de lecture, auteur. « Annuler l'envoi » sur une annonce programmée (DA7.1,
// admin) : elle ne partira pas ; une annonce envoyée ne se retire jamais. 20 par page.
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { type AdminColumn, AdminTable } from "@/components/admin-table";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toaster";
import { api, unwrap } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";
import { formatDateTime, formatDecimal } from "@/lib/format";
import { usePermissions } from "@/lib/permissions/permissions";

import { announcementsKeys, readRateText } from "./announcement-labels";

type Row = components["schemas"]["AnnouncementRow"];

const PAGE_SIZE = 20;

function dateText(row: Row, now: Date): { main: string; note: string | null } {
  if (row.status === "scheduled" && row.scheduled_at) {
    return { main: formatDateTime(row.scheduled_at, now), note: "programmée" };
  }
  if (row.status === "cancelled") {
    return {
      main: formatDateTime(row.scheduled_at ?? row.created_at, now),
      note: row.cancelled_at ? `annulée le ${formatDateTime(row.cancelled_at, now)}` : "annulée",
    };
  }
  return { main: formatDateTime(row.sent_at ?? row.created_at, now), note: null };
}

export function AnnouncementsTable() {
  const [page, setPage] = useState(1);
  const [cancelling, setCancelling] = useState<Row | null>(null);
  const permissions = usePermissions();
  const queryClient = useQueryClient();
  const toast = useToast();
  const now = new Date();

  const announcements = useQuery({
    queryKey: announcementsKeys.list(page),
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/admin/announcements", { params: { query: { page, size: PAGE_SIZE } } }),
      ),
    placeholderData: keepPreviousData,
  });

  const columns: AdminColumn<Row>[] = [
    {
      id: "date",
      header: "Date",
      cell: (row) => {
        const date = dateText(row, now);
        return (
          <span className="flex flex-col whitespace-nowrap">
            <span className="text-ink-muted">{date.main}</span>
            {date.note ? (
              <span
                className={
                  row.status === "scheduled"
                    ? "text-current-text text-xs leading-4 font-medium"
                    : "text-ink-muted text-xs leading-4"
                }
              >
                {date.note}
              </span>
            ) : null}
          </span>
        );
      },
    },
    {
      id: "announcement",
      header: "Annonce",
      cell: (row) => (
        <span className="flex max-w-md flex-col">
          <span className="text-ink font-medium">{row.title}</span>
          <span className="text-ink-muted line-clamp-2 text-xs leading-4">{row.body}</span>
        </span>
      ),
    },
    {
      id: "audience",
      header: "Destinataires",
      cell: (row) =>
        row.recipients !== null
          ? `${row.audience_label} · ${formatDecimal(row.recipients, 0)}`
          : row.audience_label,
    },
    {
      id: "read",
      header: "Lue par",
      cell: (row) => readRateText(row.read_rate_percent),
      align: "right",
    },
    {
      id: "author",
      header: "Envoyée par",
      cell: (row) => (
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span>{row.created_by}</span>
          {row.status === "scheduled" && permissions.can("send_announcement") ? (
            <Button size="sm" variant="danger" onClick={() => setCancelling(row)}>
              Annuler l’envoi
            </Button>
          ) : null}
        </span>
      ),
    },
  ];

  return (
    <section aria-labelledby="annonces-titre" className="flex min-w-0 flex-col gap-2.5">
      <h2 id="annonces-titre" className="text-ink text-[15px] leading-[22px] font-semibold">
        Annonces envoyées et programmées
      </h2>
      <AdminTable<Row>
        label="Annonces"
        columns={columns}
        rows={announcements.data?.items}
        rowKey={(row) => String(row.id)}
        loading={announcements.isPending}
        refetching={announcements.isFetching && !announcements.isPending}
        error={announcements.error}
        onRetry={() => void announcements.refetch()}
        empty={{
          title: "Aucune annonce pour l’instant.",
          description: "Les annonces envoyées ou programmées apparaîtront ici.",
        }}
        pagination={
          announcements.data
            ? {
                page,
                size: PAGE_SIZE,
                total: announcements.data.total,
                onPageChange: setPage,
              }
            : undefined
        }
      />
      <ConfirmDialog
        open={cancelling !== null}
        onOpenChange={(open) => !open && setCancelling(null)}
        variant="danger"
        title="Annuler l’envoi de cette annonce ?"
        description={
          <>
            <p>« {cancelling?.title} »</p>
            <p>
              Elle ne partira pas
              {cancelling?.scheduled_at
                ? ` le ${formatDateTime(cancelling.scheduled_at, now)}`
                : ""}
              . Elle reste dans la liste, marquée « annulée ».
            </p>
          </>
        }
        confirmLabel="Annuler l’envoi"
        pendingLabel="Annulation…"
        onConfirm={async () => {
          if (!cancelling) return;
          await unwrap(
            api.POST("/api/v1/admin/announcements/{announcement_id}/cancel", {
              params: { path: { announcement_id: cancelling.id } },
            }),
          );
          toast("Envoi annulé : l’annonce ne partira pas.");
          await queryClient.invalidateQueries({ queryKey: announcementsKeys.all });
        }}
      />
    </section>
  );
}
