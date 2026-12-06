"use client";

// Écran A1 « Tableau de bord » (maquette `Main.dc.html`), page d'accueil de l'équipe après connexion
// (`GET /admin/stats`, mois en cours seulement : DA9.1). Quatre indicateurs qui ouvrent leur liste
// (encaissé du mois, factures impayées, paiements non aboutis sur 7 jours, transactions en attente) ;
// encaissements des 30 derniers jours et factures de la dernière période par statut, chacun avec son
// ÉQUIVALENT EN TEXTE ; « À surveiller » (chaque point ouvre l'écran concerné) ; activité récente de
// l'équipe. Pas de relecture automatique (DA2.3) : « Actualiser ». La recherche globale de la maquette
// n'a pas de route dans l'API : absente.
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Hourglass,
  MailX,
  ReceiptText,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

import { AdminKpi } from "@/components/admin-kpi";
import { RefreshControl } from "@/components/refresh-control";
import { ErrorState } from "@/components/ui/state-block";
import { api, unwrap } from "@/lib/api/client";
import { describeError } from "@/lib/api/errors";
import type { components } from "@/lib/api/schema";
import {
  calendarDate,
  formatCalendarDate,
  formatDateTime,
  formatDecimal,
  formatFcfa,
  formatFcfaValue,
  formatPercent,
  formatTime,
  formatWeekdayDate,
} from "@/lib/format";
import { usePermissions } from "@/lib/permissions/permissions";
import { firstName, ROLE_LABELS, useTeamMember } from "@/lib/session/session-context";
import { billStatus } from "@/lib/status/statuses";
import { cn } from "@/lib/utils";

import { TeamPage } from "../shell/team-page";
import { CollectionsChart } from "./collections-chart";
import { changeText, dashboardKeys, pointsText, watchTarget, watchText } from "./dashboard-labels";

type Stats = components["schemas"]["AdminStats"];
type BillStatus = components["schemas"]["BillStatus"];

const WATCH_ICONS: Record<string, { icon: LucideIcon; classes: string }> = {
  stuck_payment: { icon: Hourglass, classes: "bg-warning-soft text-warning-text" },
  repeated_failures: { icon: XCircle, classes: "bg-error-soft text-error-text" },
  reading_anomalies: { icon: AlertTriangle, classes: "bg-warning-soft text-warning-text" },
  long_overdue: { icon: Clock, classes: "bg-error-soft text-error-text" },
  unissued_bills: { icon: ReceiptText, classes: "bg-warning-soft text-warning-text" },
  failed_emails: { icon: MailX, classes: "bg-warning-soft text-warning-text" },
};

const STATUS_COLORS: Record<BillStatus, string> = {
  paid: "bg-success",
  unpaid: "bg-current-base",
  pending_payment: "bg-warning",
  overdue: "bg-error",
  cancelled: "bg-ink-faint",
};

export function DashboardScreen() {
  const member = useTeamMember();
  const stats = useQuery({
    queryKey: dashboardKeys.stats,
    queryFn: () => unwrap(api.GET("/api/v1/admin/stats")),
  });
  const generated = stats.data ? new Date(stats.data.generated_at) : null;
  const today = generated ? `${formatWeekdayDate(generated)} ${generated.getUTCFullYear()}` : null;

  return (
    <TeamPage
      title="Tableau de bord"
      description={`Bonjour ${firstName(member.full_name)}.${today ? ` ${today} · ${stats.data?.month_label ?? ""} (mois en cours)` : ""}`}
      actions={
        <RefreshControl
          updatedAt={stats.dataUpdatedAt}
          refreshing={stats.isFetching}
          onRefresh={() => void stats.refetch()}
        />
      }
    >
      {stats.isError && !stats.data ? (
        <ErrorState
          message={describeError(stats.error).message}
          reference={describeError(stats.error).reference}
          onRetry={() => void stats.refetch()}
          retrying={stats.isFetching}
        />
      ) : stats.data ? (
        <Content stats={stats.data} />
      ) : (
        <p role="status" className="text-ink-muted">
          Chargement du tableau de bord…
        </p>
      )}
    </TeamPage>
  );
}

function Content({ stats }: { stats: Stats }) {
  const permissions = usePermissions();
  const now = new Date();
  const collected = stats.collected_this_month;
  const unpaid = stats.unpaid_bills;
  const failures = stats.failure_rate_7_days;
  const pending = stats.pending_transactions;
  const month = stats.month_label.split(" ")[0]?.toLowerCase() ?? "";

  return (
    <>
      <section aria-label="Indicateurs" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AdminKpi
          label={`Encaissé en ${month}`}
          value={formatFcfaValue(collected.amount)}
          unit="FCFA"
          href="/transactions?status=reussie"
          delta={
            collected.change_percent !== null
              ? {
                  text: `${changeText(collected.change_percent)} vs le mois précédent à la même date`,
                  tone: collected.change_percent >= 0 ? "success" : "error",
                }
              : { text: `${formatDecimal(collected.payments, 0)} paiements`, tone: "neutral" }
          }
        />
        <AdminKpi
          label="Factures impayées"
          value={formatDecimal(unpaid.count, 0)}
          href="/factures"
          delta={{
            text: `dont ${formatDecimal(unpaid.overdue_count, 0)} en retard · ${formatFcfa(unpaid.amount)}`,
            tone: unpaid.overdue_count > 0 ? "warning" : "neutral",
          }}
        />
        <AdminKpi
          label="Paiements non aboutis (7 jours)"
          value={
            failures.rate_percent !== null
              ? formatPercent(Math.round(failures.rate_percent * 10) / 10)
              : "—"
          }
          href="/transactions?status=echouee"
          delta={
            failures.change_points !== null
              ? {
                  text: `${pointsText(failures.change_points)} vs la semaine précédente`,
                  tone: failures.change_points <= 0 ? "success" : "error",
                }
              : {
                  text:
                    failures.finished > 0
                      ? `${formatDecimal(failures.not_completed, 0)} sur ${formatDecimal(failures.finished, 0)} paiements terminés`
                      : "aucun paiement terminé",
                  tone: "neutral",
                }
          }
        />
        <AdminKpi
          label="Transactions en attente"
          value={formatDecimal(pending.count, 0)}
          href="/transactions?status=en_attente"
          delta={
            pending.older_than_10_minutes > 0
              ? {
                  text: `dont ${formatDecimal(pending.older_than_10_minutes, 0)} depuis plus de 10 min`,
                  tone: "warning",
                }
              : { text: "aucune bloquée", tone: "neutral" }
          }
        />
      </section>

      <div className="flex flex-wrap gap-3">
        <section
          aria-labelledby="encaissements-titre"
          className="bg-surface-1 border-line flex min-w-0 flex-[2_1_480px] flex-col gap-3.5 rounded-md border p-[18px]"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="encaissements-titre"
              className="text-ink text-[15px] leading-[22px] font-semibold"
            >
              Encaissements des 30 derniers jours
            </h2>
            <span className="text-ink-muted text-xs leading-4">
              Total :{" "}
              <strong className="text-ink font-semibold">
                {formatFcfa(stats.collections_30_days.total)}
              </strong>{" "}
              · {formatDecimal(stats.collections_30_days.payments, 0)} paiements
            </span>
          </div>
          <CollectionsChart collections={stats.collections_30_days} />
        </section>
        <BillsByStatus stats={stats} />
      </div>

      <div className="flex flex-wrap gap-3">
        <section
          aria-labelledby="surveiller-titre"
          className="bg-surface-1 border-line min-w-0 flex-[1_1_420px] overflow-hidden rounded-md border"
        >
          <div className="flex items-baseline justify-between px-[18px] pt-4 pb-2.5">
            <h2 id="surveiller-titre" className="text-ink text-[15px] leading-[22px] font-semibold">
              À surveiller
            </h2>
            <span className="text-ink-muted text-xs leading-4">
              {stats.watchlist.length} point{stats.watchlist.length > 1 ? "s" : ""}
            </span>
          </div>
          {stats.watchlist.length === 0 ? (
            <p className="text-ink-muted border-line border-t px-[18px] py-3 text-[13px]">
              Rien à surveiller pour l’instant.
            </p>
          ) : (
            <ul>
              {stats.watchlist.map((item, index) => {
                const target = watchTarget(item);
                const text = watchText(item);
                const style = WATCH_ICONS[item.kind] ?? WATCH_ICONS.reading_anomalies!;
                const Icon = style.icon;
                return (
                  <li key={`${item.kind}-${index}`} className="border-line border-t">
                    <Link
                      href={target.href}
                      className="hover:bg-surface-2 flex items-center gap-3 px-[18px] py-3"
                    >
                      <span
                        className={cn(
                          "grid size-8 shrink-0 place-items-center rounded-[10px]",
                          style.classes,
                        )}
                      >
                        <Icon aria-hidden="true" className="size-4" />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-ink text-[14px] leading-5 font-medium">
                          {text.title}
                        </span>
                        <span className="text-ink-muted text-xs leading-4">{text.detail}</span>
                      </span>
                      <span className="text-volt-text flex shrink-0 items-center gap-1 text-[13px] leading-5 font-medium">
                        {target.action}
                        <ArrowRight aria-hidden="true" className="size-3.5" />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="activite-titre"
          className="bg-surface-1 border-line min-w-0 flex-[1_1_360px] overflow-hidden rounded-md border"
        >
          <div className="flex items-baseline justify-between px-[18px] pt-4 pb-2.5">
            <h2 id="activite-titre" className="text-ink text-[15px] leading-[22px] font-semibold">
              Activité récente de l’équipe
            </h2>
            {permissions.can("view_audit_log") ? (
              <Link href="/journal" className="text-volt-text text-[13px] leading-5 font-medium">
                Journal complet
              </Link>
            ) : null}
          </div>
          {stats.team_activity.length === 0 ? (
            <p className="text-ink-muted border-line border-t px-[18px] py-3 text-[13px]">
              Aucune action de l’équipe pour l’instant.
            </p>
          ) : (
            <ul>
              {stats.team_activity.map((activity, index) => {
                const sameDay = new Date(activity.at).toDateString() === now.toDateString();
                return (
                  <li
                    key={`${activity.at}-${index}`}
                    className="border-line flex gap-3 border-t px-[18px] py-3 text-[13px] leading-5"
                  >
                    <span className="text-ink-muted w-24 shrink-0 text-xs leading-5 tabular-nums">
                      {sameDay ? formatTime(activity.at) : formatDateTime(activity.at, now)}
                    </span>
                    <span>
                      <strong className="font-semibold">{activity.actor_name}</strong>
                      <span className="text-ink-muted">
                        {" "}
                        ({ROLE_LABELS[activity.actor_role] ?? activity.actor_role})
                      </span>{" "}
                      {activity.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
      {stats.demo ? (
        <p className="text-ink-muted text-xs leading-4">
          Données simulées (mode démo) : aucun encaissement ni débit réel.
        </p>
      ) : null}
    </>
  );
}

// « Factures émises ces 60 derniers jours » (démo vivante, V5) : avec les tournées de facturation,
// des factures sortent chaque semaine ; il n'y a plus une seule « dernière période ».
function BillsByStatus({ stats }: { stats: Stats }) {
  const latest = stats.recent_bills;
  const shown = latest.by_status.filter((line) => line.count > 0);
  const summary = `${formatDecimal(latest.issued, 0)} factures : ${shown
    .map((line) => `${formatDecimal(line.count, 0)} ${billStatus(line.status).label.toLowerCase()}`)
    .join(", ")}`;
  return (
    <section
      aria-labelledby="statuts-titre"
      className="bg-surface-1 border-line flex min-w-0 flex-[1_1_300px] flex-col gap-3.5 rounded-md border p-[18px]"
    >
      <h2 id="statuts-titre" className="text-ink text-[15px] leading-[22px] font-semibold">
        Factures émises ces {latest.days} derniers jours, par statut
      </h2>
      {latest.issued === 0 ? (
        <p className="text-ink-muted text-[13px]">
          Aucune facture émise ces {latest.days} derniers jours.
        </p>
      ) : (
        <>
          <div
            role="img"
            aria-label={summary}
            className="flex h-3.5 gap-0.5 overflow-hidden rounded-full"
          >
            {shown.map((line) => (
              <span
                key={line.status}
                className={cn("min-w-[3px]", STATUS_COLORS[line.status])}
                style={{ flexGrow: line.count }}
              />
            ))}
          </div>
          <ul className="flex flex-col gap-2.5 text-[13px] leading-5">
            {latest.by_status.map((line) => (
              <li key={line.status}>
                <Link
                  href={`/factures?status=${line.status}`}
                  className="hover:bg-surface-2 -mx-1 flex items-center gap-2 rounded-sm px-1"
                >
                  <span
                    aria-hidden="true"
                    className={cn("size-2.5 rounded-[3px]", STATUS_COLORS[line.status])}
                  />
                  <span className="flex-1">{billStatus(line.status).label}</span>
                  <span className="font-semibold tabular-nums">{formatDecimal(line.count, 0)}</span>
                  <span className="text-ink-muted w-14 text-right tabular-nums">
                    {formatPercent(Math.round(line.percent * 10) / 10)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <span className="text-ink-muted mt-auto text-xs leading-4">
        {formatDecimal(latest.issued, 0)} factures bimestrielles émises depuis le{" "}
        {formatCalendarDate(calendarDate(latest.since))}, toutes tournées confondues
      </span>
    </section>
  );
}
