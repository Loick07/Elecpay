"use client";

// Écran A6 « Détail d'une facture » (maquette `Facture.dc.html` ; `backend/docs/FACTURES.md` et
// `FACTURE_E2C.md` font foi) : fil d'Ariane, en-tête (période, foyer, statut, montant, client,
// échéance), les lignes E²C avec le total hors taxes, période, compteur, index, tarif appliqué,
// source des relevés (simulée en démo), payeurs autorisés ; à droite l'historique et les transactions
// liées. Facture annulée : bandeau (date, auteur, motif) et lien vers la facture réémise.
// AUCUN montant ni aucune ligne ne se modifie ici (aucun champ de saisie : testé).
import { useQuery } from "@tanstack/react-query";
import { FileX } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { RefreshControl } from "@/components/refresh-control";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { ErrorState, StateBlock } from "@/components/ui/state-block";
import { api, unwrap } from "@/lib/api/client";
import { ApiError, describeError } from "@/lib/api/errors";
import type { components } from "@/lib/api/schema";
import {
  calendarDate,
  formatBillPeriod,
  formatCalendarDate,
  formatDateTime,
  formatFcfa,
  formatFcfaValue,
  formatIndexValue,
  formatPhone,
  formatWhAsKwh,
} from "@/lib/format";
import { eventText } from "@/lib/journal";
import { billStatus, transactionStatus } from "@/lib/status/statuses";

import { TeamPage } from "../shell/team-page";
import { OPERATOR_LABELS } from "../users/user-labels";
import { BillActions } from "./bill-actions";
import { BillPdfButton } from "./bill-pdf-button";
import { billsKeys, lineDetail, subtotalAfter } from "./bill-labels";

type Bill = components["schemas"]["AdminBillDetail"];

function Card({ title, children, label }: { title?: string; label: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      className="bg-surface-1 border-line flex min-w-0 flex-col gap-3 rounded-md border p-[18px]"
    >
      {title ? (
        <h2 className="text-ink text-[15px] leading-[22px] font-semibold">{title}</h2>
      ) : null}
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 text-[13px] leading-5">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-ink text-right font-medium">{children}</dd>
    </div>
  );
}

export function BillDetail({ id }: { id: number }) {
  const detail = useQuery({
    queryKey: billsKeys.detail(id),
    queryFn: () =>
      unwrap(api.GET("/api/v1/admin/bills/{bill_id}", { params: { path: { bill_id: id } } })),
  });

  if (detail.isPending) {
    return (
      <p role="status" className="text-ink-muted">
        Chargement de la facture…
      </p>
    );
  }
  if (detail.isError) {
    const notFound = detail.error instanceof ApiError && detail.error.status === 404;
    return (
      <TeamPage title={notFound ? "Facture introuvable" : "Facture"}>
        {notFound ? (
          <StateBlock
            icon={FileX}
            title="Cette facture n’existe pas"
            description={
              <Link href="/factures" className="text-volt-text underline-offset-4 hover:underline">
                Retour à la liste des factures
              </Link>
            }
          />
        ) : (
          <ErrorState
            message={describeError(detail.error).message}
            reference={describeError(detail.error).reference}
            onRetry={() => void detail.refetch()}
            retrying={detail.isFetching}
          />
        )}
      </TeamPage>
    );
  }
  return (
    <Content
      bill={detail.data}
      updatedAt={detail.dataUpdatedAt}
      refreshing={detail.isFetching}
      onRefresh={() => void detail.refetch()}
    />
  );
}

function Content({
  bill,
  updatedAt,
  refreshing,
  onRefresh,
}: {
  bill: Bill;
  updatedAt: number;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const now = new Date();
  const lines = [...bill.lines].sort((a, b) => a.position - b.position);
  const split = subtotalAfter(lines);
  const beforeTax = split === null ? [] : lines.slice(0, split + 1);
  const taxes = split === null ? lines : lines.slice(split + 1);
  const sources = bill.readings;

  return (
    <>
      <nav aria-label="Fil d’Ariane" className="text-ink-muted text-[13px] leading-5">
        <Link href="/factures" className="hover:text-ink underline-offset-4 hover:underline">
          Factures
        </Link>
        <span aria-hidden="true"> › </span>
        <span aria-current="page" className="text-ink font-mono">
          {bill.reference}
        </span>
      </nav>

      {bill.status === "cancelled" ? (
        <Alert tone="warning">
          Facture annulée
          {bill.cancelled_at ? ` le ${formatDateTime(bill.cancelled_at, now)}` : ""}
          {bill.cancelled_by ? ` par ${bill.cancelled_by}` : ""}
          {bill.cancelled_reason ? ` · motif : « ${bill.cancelled_reason} »` : ""}. Elle reste
          consultable.
          {bill.replaced_by ? (
            <>
              {" "}
              Réémise :{" "}
              <Link href={`/factures/${bill.replaced_by.id}`} className="font-semibold underline">
                N° {bill.replaced_by.reference}
              </Link>
              .
            </>
          ) : null}
        </Alert>
      ) : null}
      {bill.replaces ? (
        <Alert tone="info">
          Cette facture remplace la facture annulée{" "}
          <Link href={`/factures/${bill.replaces.id}`} className="font-semibold underline">
            N° {bill.replaces.reference}
          </Link>
          .
        </Alert>
      ) : null}

      <section
        aria-label="Facture"
        className="bg-surface-1 border-line flex flex-wrap items-start justify-between gap-4 rounded-md border p-[18px]"
      >
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-ink text-[17px] leading-6 font-semibold">
              {bill.period_label}
              {bill.household_name ? ` · ${bill.household_name}` : ""}
            </h1>
            <StatusBadge status={billStatus(bill.status)} />
          </div>
          <p className="text-admin-kpi text-ink tabular-nums">
            {formatFcfaValue(bill.amount_total)}{" "}
            <span className="text-ink-muted text-[13px] font-medium">FCFA</span>
          </p>
          <p className="text-ink-muted text-[13px] leading-5">
            Client : {bill.owner_name ?? "compteur détaché"} · échéance le{" "}
            {formatCalendarDate(calendarDate(bill.due_date))}
            {bill.paid_at ? ` · payée le ${formatDateTime(bill.paid_at, now)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-start justify-end gap-2">
          <BillPdfButton billId={bill.id} reference={bill.reference} />
          <BillActions bill={bill} />
        </div>
      </section>

      <div className="flex justify-end">
        <RefreshControl updatedAt={updatedAt} refreshing={refreshing} onRefresh={onRefresh} />
      </div>

      <div className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-0 flex-[2_1_560px] flex-col gap-3">
          <Card title="Lignes de la facture" label="Lignes de la facture">
            <dl className="flex flex-col gap-2 tabular-nums">
              {beforeTax.map((line) => (
                <LineRow key={line.position} label={line.label} detail={lineDetail(line)}>
                  {formatFcfa(line.amount)}
                </LineRow>
              ))}
              <LineRow label="Total hors taxes" strong>
                {formatFcfa(bill.amount_ht)}
              </LineRow>
              {taxes.map((line) => (
                <LineRow key={line.position} label={line.label} detail={lineDetail(line)}>
                  {formatFcfa(line.amount)}
                </LineRow>
              ))}
              <LineRow label="Total" strong>
                {formatFcfa(bill.amount_total)}
              </LineRow>
            </dl>
            <p className="text-ink-muted text-xs leading-4">
              Calcul identique à la facture E²C (décimales coupées à chaque ligne).
              {bill.tariff.is_assumption
                ? " Prix et droit à la consommation : hypothèse à confirmer sur de vraies factures."
                : ""}
            </p>
          </Card>

          <Card label="Période, compteur et relevés">
            <dl className="flex flex-col gap-2">
              <Row label="Période">
                {formatBillPeriod(calendarDate(bill.period_start), calendarDate(bill.period_end))}
              </Row>
              <Row label="Compteur">
                <span className="font-mono">{bill.meter_reference}</span>
                {bill.meter_label ? ` · ${bill.meter_label}` : ""}
              </Row>
              {bill.customer_number ? (
                <Row label="N° client E²C">{bill.customer_number}</Row>
              ) : null}
              <Row label="Index">
                {formatIndexValue(bill.previous_index_wh / 1000)} →{" "}
                {formatIndexValue(bill.current_index_wh / 1000)} kWh
              </Row>
              <Row label="Consommation">{formatWhAsKwh(bill.consumption_wh)}</Row>
              <Row label="Tarif appliqué">
                {bill.tariff.code} · {bill.tariff.label}
              </Row>
              <Row label="Source des relevés">
                {sources.bill_source === "simulated" ? "Simulateur (mode démo)" : "E²C"} ·{" "}
                {sources.daily_readings} relevés, {sources.estimated}{" "}
                {sources.estimated > 1 ? "estimés" : "estimé"}
                {sources.anomalies > 0
                  ? `, ${sources.anomalies} en anomalie (exclus du calcul)`
                  : ""}
              </Row>
              <Row label="Payeurs autorisés">
                {bill.authorized_payers.length === 0
                  ? "—"
                  : bill.authorized_payers
                      .map(
                        (payer) =>
                          `${payer.full_name} (${payer.role === "owner" ? "titulaire" : "payeur délégué"})`,
                      )
                      .join(", ")}
              </Row>
            </dl>
          </Card>

          <p className="text-ink-muted bg-surface-2 rounded-[10px] p-3 text-[13px] leading-5">
            Les montants et les lignes ne se modifient pas à la main. Une erreur se corrige en
            annulant la facture avec un motif, puis en réémettant la période à partir des relevés.
            Une facture payée ne peut plus être annulée.
          </p>
        </div>

        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-3">
          <Card title="Historique" label="Historique">
            {bill.history.length === 0 ? (
              <p className="text-ink-muted text-[13px]">Rien pour l’instant.</p>
            ) : (
              <ol className="flex flex-col gap-2.5 text-[13px] leading-5">
                {bill.history.map((event, index) => (
                  <li key={`${event.at}-${index}`} className="flex flex-col">
                    <span className="text-ink font-medium">
                      {eventText(event.label, event.actor_name)}
                    </span>
                    <span className="text-ink-muted">
                      {formatDateTime(event.at, now)}
                      {event.detail ? ` · ${event.detail}` : ""}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
          <Card title="Transactions liées" label="Transactions liées">
            {bill.transactions.length === 0 ? (
              <p className="text-ink-muted text-[13px]">
                Aucune tentative de paiement pour l’instant.
              </p>
            ) : (
              <ul className="flex flex-col gap-2.5 text-[13px] leading-5">
                {bill.transactions.map((payment) => (
                  <li key={payment.id} className="flex flex-col gap-1">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono">{payment.reference}</span>
                      <StatusBadge status={transactionStatus(payment.status)} />
                    </span>
                    <span className="text-ink-muted">
                      {formatFcfa(payment.amount)} ·{" "}
                      {OPERATOR_LABELS[payment.operator] ?? payment.operator_label} ·{" "}
                      {payment.payer_name} · {formatPhone(payment.phone_number)}
                    </span>
                    <span className="text-ink-muted">
                      {payment.failure_reason ??
                        formatDateTime(payment.confirmed_at ?? payment.initiated_at, now)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

function LineRow({
  label,
  detail,
  strong = false,
  children,
}: {
  label: string;
  detail?: string | null;
  strong?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={
        strong
          ? "border-line flex justify-between gap-4 border-t pt-2 text-[14px] leading-5 font-semibold"
          : "flex justify-between gap-4 text-[13px] leading-5"
      }
    >
      <dt className="text-ink">
        {label}
        {detail ? <span className="text-ink-muted font-normal"> · {detail}</span> : null}
      </dt>
      <dd className="text-ink text-right whitespace-nowrap">{children}</dd>
    </div>
  );
}
