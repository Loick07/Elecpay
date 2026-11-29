"use client";

// Panneau de détail d'un compteur (maquette A4), À CÔTÉ de la liste : référence et état du jour,
// foyer et titulaire, puissance, index d'hier et d'aujourd'hui, explication de l'API, anomalies non
// classées, dernière facture, 14 derniers relevés.
// Traitement d'une anomalie (admin) — le relevé n'est JAMAIS modifié, il reste exclu des factures :
// - « Demander un relevé de contrôle » : note facultative, une seule fois ;
// - « Classer sans suite » : note obligatoire (5 caractères), possible aussi après un contrôle.
// Le support voit tout, sans bouton. Chaque action est inscrite au journal par le backend.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";

import { ConfirmWithReason } from "@/components/confirm-with-reason";
import { DetailPanel } from "@/components/detail-panel";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/state-block";
import { useToast } from "@/components/ui/toaster";
import { api, unwrap } from "@/lib/api/client";
import { describeError } from "@/lib/api/errors";
import type { components } from "@/lib/api/schema";
import {
  calendarDate,
  formatCalendarDate,
  formatDateTime,
  formatFcfa,
  formatWhAsKwh,
} from "@/lib/format";
import { usePermissions } from "@/lib/permissions/permissions";
import { billStatus } from "@/lib/status/statuses";
import { REASON_LIMITS } from "@/lib/validation";

import { menuCountsKeys } from "../shell/sidebar";
import {
  anomalyStatusText,
  indexText,
  metersKeys,
  powerText,
  TODAY_STATUSES,
} from "./meter-labels";

type Detail = components["schemas"]["AdminMeterDetail"];
type Anomaly = Detail["anomalies"][number];

export function MeterPanel({ meterId, onClose }: { meterId: number; onClose: () => void }) {
  const detail = useQuery({
    queryKey: metersKeys.detail(meterId),
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/admin/meters/{meter_id}", { params: { path: { meter_id: meterId } } }),
      ),
  });

  // UN SEUL panneau du chargement à l'affichage : son titre change, mais il garde la ligne qui
  // l'a ouvert pour lui rendre le focus à la fermeture (deux panneaux successifs la perdaient).
  const meter = detail.data;
  return (
    <DetailPanel
      title={meter ? (meter.household?.name ?? "Compteur détaché") : "Compteur"}
      subtitle={meter ? subtitleOf(meter) : undefined}
      badge={
        meter ? (
          <>
            <span className="text-ink font-mono text-[13px] font-medium">{meter.reference}</span>
            <StatusBadge status={TODAY_STATUSES[meter.today_status]} />
          </>
        ) : undefined
      }
      onClose={onClose}
    >
      {meter ? (
        <Content meter={meter} />
      ) : detail.isError ? (
        <ErrorState
          message={describeError(detail.error).message}
          reference={describeError(detail.error).reference}
          onRetry={() => void detail.refetch()}
          retrying={detail.isFetching}
        />
      ) : (
        <p role="status" className="text-ink-muted">
          Chargement du compteur…
        </p>
      )}
    </DetailPanel>
  );
}

function subtitleOf(meter: Detail): string {
  const household = meter.household;
  return [
    household
      ? `${household.owner_name}${household.district ? ` · ${household.district}` : ""}`
      : null,
    powerText(meter.subscribed_power_va),
    meter.status === "suspended" ? "suspendu" : meter.status === "terminated" ? "résilié" : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function Content({ meter }: { meter: Detail }) {
  const now = new Date();
  const permissions = usePermissions();
  const isAdmin = permissions.hasLevel("admin");

  return (
    <>
      <dl className="grid grid-cols-2 gap-2.5 text-[13px] leading-5 tabular-nums">
        <div className="flex flex-col">
          <dt className="text-ink-muted text-xs">Index d’hier</dt>
          <dd className="font-semibold">{indexText(meter.yesterday?.index_wh) ?? "non reçu"}</dd>
        </div>
        <div className="flex flex-col">
          <dt className="text-ink-muted text-xs">Index d’aujourd’hui</dt>
          <dd className="font-semibold">{indexText(meter.today?.index_wh) ?? "non reçu"}</dd>
        </div>
        {meter.customer_number ? (
          <div className="flex flex-col">
            <dt className="text-ink-muted text-xs">N° client E²C</dt>
            <dd className="font-semibold">{meter.customer_number}</dd>
          </div>
        ) : null}
        {meter.label ? (
          <div className="flex flex-col">
            <dt className="text-ink-muted text-xs">Nom du compteur</dt>
            <dd className="font-semibold">{meter.label}</dd>
          </div>
        ) : null}
      </dl>
      <p className="bg-surface-2 text-ink-muted rounded-[10px] p-3 text-[13px] leading-5">
        {meter.explanation}
      </p>

      {meter.anomalies.length > 0 ? (
        <section aria-label="Anomalies" className="flex flex-col gap-2.5">
          <h3 className="text-ink text-[14px] leading-5 font-semibold">Anomalies</h3>
          <ul className="flex flex-col gap-2.5">
            {meter.anomalies.map((anomaly) => (
              <AnomalyItem
                key={anomaly.reading_id}
                anomaly={anomaly}
                meterId={meter.id}
                reference={meter.reference}
                canAct={isAdmin}
              />
            ))}
          </ul>
          <p className="text-ink-faint text-xs leading-4">
            Un relevé en anomalie n’entre pas dans le calcul d’une facture tant qu’il n’est pas
            vérifié. Il n’est jamais modifié.
          </p>
        </section>
      ) : null}

      {meter.last_bill ? (
        <p className="text-[13px] leading-5">
          <span className="text-ink-muted">Dernière facture : </span>
          <Link
            href={`/factures/${meter.last_bill.id}`}
            className="font-mono underline-offset-4 hover:underline"
          >
            {meter.last_bill.reference}
          </Link>{" "}
          · {meter.last_bill.period_label} · {formatFcfa(meter.last_bill.amount_total)} ·{" "}
          {billStatus(meter.last_bill.status).label.toLowerCase()} · échéance le{" "}
          {formatCalendarDate(calendarDate(meter.last_bill.due_date))}
        </p>
      ) : null}

      {meter.recent_readings.length > 0 ? (
        <details className="text-[13px] leading-5">
          <summary className="text-ink cursor-pointer font-medium">
            {meter.recent_readings.length} derniers relevés
          </summary>
          <table className="mt-2 w-full border-collapse tabular-nums">
            <caption className="sr-only">Derniers relevés du compteur {meter.reference}</caption>
            <thead>
              <tr className="text-ink-muted text-xs">
                <th scope="col" className="py-1 text-left font-medium">
                  Relevé
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  Index
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  Consommé
                </th>
              </tr>
            </thead>
            <tbody>
              {meter.recent_readings.map((reading) => (
                <tr key={reading.id} className="border-line border-t">
                  <td className="py-1">
                    {formatDateTime(reading.read_at, now)}
                    {reading.is_anomaly ? (
                      <span className="text-error-text"> · anomalie</span>
                    ) : reading.is_estimated ? (
                      <span className="text-ink-muted"> · estimé</span>
                    ) : null}
                  </td>
                  <td className="py-1 text-right">{indexText(reading.index_wh)}</td>
                  <td className="py-1 text-right">{formatWhAsKwh(reading.consumption_wh)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      ) : null}
    </>
  );
}

function AnomalyItem({
  anomaly,
  meterId,
  reference,
  canAct,
}: {
  anomaly: Anomaly;
  meterId: number;
  reference: string;
  canAct: boolean;
}) {
  const now = new Date();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [dialog, setDialog] = useState<"control" | "dismiss" | null>(null);
  const path = { params: { path: { meter_id: meterId, reading_id: anomaly.reading_id } } };
  const close = (open: boolean) => !open && setDialog(null);
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: metersKeys.all }),
      queryClient.invalidateQueries({ queryKey: menuCountsKeys.anomalies }),
    ]);

  return (
    <li className="border-line flex flex-col gap-1.5 rounded-[10px] border p-3 text-[13px] leading-5">
      <span className="text-ink font-medium">
        Relevé du {formatDateTime(anomaly.read_at, now)} : {indexText(anomaly.index_wh)}
        {anomaly.previous_index_wh !== null
          ? ` (précédent : ${indexText(anomaly.previous_index_wh)})`
          : ""}
      </span>
      <span className="text-ink-muted">{anomaly.reason}</span>
      <span className={anomaly.status ? "text-ink-muted" : "text-warning-text font-medium"}>
        {anomalyStatusText(anomaly.status)}
        {anomaly.handled_by ? ` par ${anomaly.handled_by}` : ""}
        {anomaly.handled_at ? ` le ${formatDateTime(anomaly.handled_at, now)}` : ""}
        {anomaly.note ? ` · « ${anomaly.note} »` : ""}
      </span>
      {canAct ? (
        <div className="flex flex-wrap gap-2 pt-1">
          {anomaly.status === null ? (
            <Button size="sm" variant="primary" onClick={() => setDialog("control")}>
              Demander un relevé de contrôle
            </Button>
          ) : null}
          {anomaly.status !== "dismissed" ? (
            <Button size="sm" onClick={() => setDialog("dismiss")}>
              Classer sans suite
            </Button>
          ) : null}
        </div>
      ) : null}

      <ConfirmWithReason
        open={dialog === "control"}
        onOpenChange={close}
        title={`Demander un relevé de contrôle pour ${reference} ?`}
        description={
          <p>
            Un nouveau relevé sera demandé pour vérifier l’index. Le relevé en anomalie n’est pas
            modifié et reste exclu des factures. Une seule demande par anomalie.
          </p>
        }
        reasonLabel="Note pour le relevé de contrôle (facultative)"
        noun="Note"
        optional
        limits={REASON_LIMITS.short}
        confirmLabel="Demander le relevé"
        pendingLabel="Demande…"
        onConfirm={async (note) => {
          await unwrap(
            api.POST("/api/v1/admin/meters/{meter_id}/anomalies/{reading_id}/control", {
              ...path,
              body: { note: note || null },
            }),
          );
          toast("Relevé de contrôle demandé.");
          await refresh();
        }}
      />
      <ConfirmWithReason
        open={dialog === "dismiss"}
        onOpenChange={close}
        title={`Classer l’anomalie de ${reference} sans suite ?`}
        description={
          <p>
            L’anomalie ne sera plus à traiter. Le relevé reste gardé tel quel et exclu des factures
            ; le relevé suivant rattrape la consommation.
          </p>
        }
        reasonLabel="Note (obligatoire) : pourquoi sans suite"
        noun="Note"
        limits={REASON_LIMITS.short}
        confirmLabel="Classer sans suite"
        pendingLabel="Classement…"
        onConfirm={async (note) => {
          await unwrap(
            api.POST("/api/v1/admin/meters/{meter_id}/anomalies/{reading_id}/dismiss", {
              ...path,
              body: { note },
            }),
          );
          toast("Anomalie classée sans suite.");
          await refresh();
        }}
      />
    </li>
  );
}
