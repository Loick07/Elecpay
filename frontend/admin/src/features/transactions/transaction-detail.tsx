"use client";

// Écran A8 « Détail et rapprochement d'une transaction » (maquette `Transaction.dc.html`) : fil
// d'Ariane ; en-tête (opérateur, date, statut, montant, payeur, facture) ; « Relancer la vérification
// auprès de l'opérateur » (admin, si l'opérateur a une référence) et son avis ; rapprochement
// ElecPay ↔ opérateur d'après la DERNIÈRE vérification (« Jamais vérifiée » sinon) ; anomalies
// signalées ; litiges ; chronologie, clé d'idempotence, verrou de la facture.
// AUCUN bouton « Marquer comme payée » : seul l'opérateur confirme un paiement (testé).
// Relecture automatique toutes les 10 s tant que la transaction est en attente (DA2.3), sinon jamais.
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, Lock } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { RefreshControl } from "@/components/refresh-control";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { ErrorState, StateBlock } from "@/components/ui/state-block";
import { api, unwrap } from "@/lib/api/client";
import { ApiError, describeError } from "@/lib/api/errors";
import type { components } from "@/lib/api/schema";
import { formatDate, formatDateTime, formatFcfaValue, formatPhone, formatTime } from "@/lib/format";
import { eventText } from "@/lib/journal";
import { usePermissions } from "@/lib/permissions/permissions";
import { billStatus, transactionStatus } from "@/lib/status/statuses";
import { cn } from "@/lib/utils";

import { TeamPage } from "../shell/team-page";
import { OPERATOR_LABELS } from "../users/user-labels";
import { DisputesCard } from "./disputes";
import {
  comparisonValue,
  concordance,
  detailRefetchInterval,
  timelineDetail,
  transactionsKeys,
  waitingText,
} from "./transaction-labels";
import { RecheckButton, RecheckOutcome, useRecheck } from "./transaction-recheck";

type Detail = components["schemas"]["AdminTransactionDetail"];

const CONCORDANCE_CLASSES = {
  success: "text-success-text",
  error: "text-error-text",
  muted: "text-ink-muted",
} as const;

function Card({ title, label, children }: { title: string; label: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      className="bg-surface-1 border-line flex min-w-0 flex-col gap-3 rounded-md border p-[18px]"
    >
      <h2 className="text-ink text-[15px] leading-[22px] font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function TransactionDetail({ id }: { id: number }) {
  const detail = useQuery({
    queryKey: transactionsKeys.detail(id),
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/admin/transactions/{transaction_id}", {
          params: { path: { transaction_id: id } },
        }),
      ),
    refetchInterval: (query) => detailRefetchInterval(query.state.data),
  });

  if (detail.isPending) {
    return (
      <p role="status" className="text-ink-muted">
        Chargement de la transaction…
      </p>
    );
  }
  if (detail.isError) {
    const notFound = detail.error instanceof ApiError && detail.error.status === 404;
    return (
      <TeamPage title={notFound ? "Transaction introuvable" : "Transaction"}>
        {notFound ? (
          <StateBlock
            icon={ArrowLeftRight}
            title="Cette transaction n’existe pas"
            description={
              <Link
                href="/transactions"
                className="text-volt-text underline-offset-4 hover:underline"
              >
                Retour à la liste des transactions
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
      transaction={detail.data}
      updatedAt={detail.dataUpdatedAt}
      refreshing={detail.isFetching}
      onRefresh={() => void detail.refetch()}
    />
  );
}

function Content({
  transaction,
  updatedAt,
  refreshing,
  onRefresh,
}: {
  transaction: Detail;
  updatedAt: number;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const now = new Date();
  const permissions = usePermissions();
  const recheck = useRecheck(transaction);
  const canRecheck = permissions.can("recheck_transaction");
  const pending = transaction.status === "en_attente";
  const operator = OPERATOR_LABELS[transaction.operator] ?? transaction.operator_label;
  const view = transaction.operator_view;

  return (
    <>
      <nav aria-label="Fil d’Ariane" className="text-ink-muted text-[13px] leading-5">
        <Link href="/transactions" className="hover:text-ink underline-offset-4 hover:underline">
          Transactions
        </Link>
        <span aria-hidden="true"> › </span>
        <span aria-current="page" className="text-ink font-mono">
          {transaction.reference}
        </span>
      </nav>

      <section
        aria-label="Transaction"
        className="bg-surface-1 border-line flex flex-wrap items-end justify-between gap-4 rounded-md border p-5"
      >
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-ink-muted text-xs leading-4 font-semibold tracking-[0.06em] uppercase">
              {operator} · {formatDate(transaction.initiated_at)} à{" "}
              {formatTime(transaction.initiated_at)}
            </h1>
            <StatusBadge status={transactionStatus(transaction.status)} />
            {pending ? (
              <span className="text-ink-muted text-xs">
                {waitingText(transaction.initiated_at, now)}
              </span>
            ) : null}
          </div>
          <p className="text-admin-kpi text-ink tabular-nums">
            {formatFcfaValue(transaction.amount)}{" "}
            <span className="text-ink-muted text-[13px] font-medium">FCFA</span>
          </p>
          <p className="text-ink-muted text-[13px] leading-5">
            Payeur :{" "}
            <Link
              href={`/utilisateurs/${transaction.payer_id}`}
              className="text-ink font-medium underline-offset-4 hover:underline"
            >
              {transaction.payer_name}
            </Link>{" "}
            · facture{" "}
            <Link
              href={`/factures/${transaction.bill_id}`}
              className="text-ink font-mono underline-offset-4 hover:underline"
            >
              {transaction.bill_reference}
            </Link>{" "}
            · {formatPhone(transaction.phone_number)}
          </p>
          {transaction.failure_reason ? (
            <p className="text-ink text-[13px] leading-5">
              Motif donné par l’opérateur : {transaction.failure_reason}
            </p>
          ) : null}
          {transaction.provider === "simulated" ? (
            <p className="text-current-text text-xs leading-4">
              Opérateur simulé (mode démo) : aucun débit réel n’a lieu.
            </p>
          ) : null}
        </div>
        {canRecheck ? (
          <div className="flex max-w-sm flex-col items-end gap-1">
            {transaction.can_recheck ? (
              <RecheckButton
                transaction={{ operator_label: operator }}
                pending={recheck.isPending}
                onRecheck={() => recheck.mutate()}
              />
            ) : (
              <p className="text-admin-label text-ink-muted text-right">
                La demande n’a jamais atteint l’opérateur (aucune référence chez lui) : rien à
                vérifier.
              </p>
            )}
          </div>
        ) : null}
      </section>

      <div aria-live="polite">
        <RecheckOutcome
          recheck={recheck}
          transaction={{ ...transaction, operator_label: operator }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {pending ? (
          <p className="text-ink-muted text-[13px] leading-5">
            En attente : relue automatiquement toutes les 10 s tant que la page est ouverte.
          </p>
        ) : null}
        <RefreshControl updatedAt={updatedAt} refreshing={refreshing} onRefresh={onRefresh} />
      </div>

      <div className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-0 flex-[2_1_520px] flex-col gap-3">
          <Card title="Rapprochement ElecPay ↔ opérateur" label="Rapprochement ElecPay ↔ opérateur">
            <p className="text-ink-muted text-[13px] leading-5">
              {view
                ? `Dernière vérification le ${formatDateTime(view.checked_at, now)}${
                    view.checked_by ? ` par ${view.checked_by}` : ""
                  } · réponse de l’opérateur, référence ${view.provider_ref}.`
                : "Jamais vérifiée par l’équipe : la colonne « Opérateur » se remplit à la première relance de la vérification."}
            </p>
            <div
              role="region"
              aria-label="Comparaison ElecPay et opérateur"
              // Zone qui défile sur un petit écran : atteignable au clavier (WCAG 2.1.1, règle axe
              // « scrollable-region-focusable », revue A10.1).
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- voir ci-dessus
              tabIndex={0}
              className="overflow-x-auto"
            >
              <table className="w-full border-collapse text-[13px] leading-[18px] tabular-nums">
                <caption className="sr-only">Comparaison ElecPay et opérateur</caption>
                <thead>
                  <tr className="text-ink-muted text-xs leading-4 font-medium">
                    <th
                      scope="col"
                      className="border-line border-b px-2 py-2.5 text-left font-medium"
                    >
                      Élément
                    </th>
                    <th
                      scope="col"
                      className="border-line border-b px-2 py-2.5 text-left font-medium"
                    >
                      ElecPay
                    </th>
                    <th
                      scope="col"
                      className="border-line border-b px-2 py-2.5 text-left font-medium"
                    >
                      Opérateur
                    </th>
                    <th
                      scope="col"
                      className="border-line border-b px-2 py-2.5 text-left font-medium"
                    >
                      Concordance
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {transaction.comparison.map((line) => {
                    const match = concordance(line, view !== null);
                    const mono = line.field === "provider_ref";
                    return (
                      <tr key={line.field}>
                        <th
                          scope="row"
                          className="border-line border-b px-2 py-2.5 text-left font-normal"
                        >
                          {line.label.replace(" (FCFA)", "")}
                        </th>
                        <td
                          className={cn(
                            "border-line border-b px-2 py-2.5",
                            mono && "font-mono text-xs",
                          )}
                        >
                          {comparisonValue(line, line.elecpay, "elecpay") ?? "—"}
                        </td>
                        <td
                          className={cn(
                            "border-line border-b px-2 py-2.5",
                            mono && "font-mono text-xs",
                          )}
                        >
                          {comparisonValue(line, line.operator, "operator") ?? "—"}
                        </td>
                        <td
                          className={cn(
                            "border-line border-b px-2 py-2.5 font-semibold",
                            CONCORDANCE_CLASSES[match.tone],
                          )}
                        >
                          {match.text}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {view?.failure_reason ? (
              <p className="text-ink-muted text-[13px] leading-5">
                Motif donné par l’opérateur lors de la vérification : {view.failure_reason}
              </p>
            ) : null}
          </Card>

          {transaction.anomalies.length > 0 ? (
            <Alert tone={transaction.to_reconcile ? "warning" : "info"}>
              {transaction.to_reconcile
                ? "À rapprocher : anomalie signalée par l’opérateur, aucun litige clos."
                : "Anomalie signalée, traitée par un litige clos."}
              <ul className="mt-1 list-disc pl-5">
                {transaction.anomalies.map((anomaly, index) => (
                  <li key={`${anomaly.at}-${index}`}>
                    {eventText(anomaly.label, null)} · {formatDateTime(anomaly.at, now)}
                  </li>
                ))}
              </ul>
            </Alert>
          ) : null}

          <p className="text-ink-muted bg-surface-2 flex gap-2.5 rounded-md p-3.5 text-[13px] leading-5">
            <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              Il n’existe pas de bouton « Marquer comme payée » : seul l’opérateur confirme un
              paiement.{" "}
              {permissions.hasLevel("admin")
                ? `Si l’opérateur répond « échec » alors que le client affirme avoir été débité, ouvrez un litige avec sa preuve (SMS de l’opérateur) : il sera traité avec ${operator}.`
                : "Si le client affirme avoir été débité, transmettez à un administrateur : il ouvrira un litige."}
            </span>
          </p>

          <DisputesCard transaction={{ ...transaction, operator_label: operator }} />
        </div>

        <aside
          aria-label="Chronologie"
          className="bg-surface-1 border-line flex min-w-0 flex-[1_1_300px] flex-col gap-3.5 rounded-md border p-[18px]"
        >
          <h2 className="text-ink text-[15px] leading-[22px] font-semibold">Chronologie</h2>
          <ol className="flex flex-col gap-3.5">
            {transaction.timeline.map((event, index) => {
              // La demande de débit : écrite ici à l'heure de Brazzaville (le texte de l'API donne
              // l'expiration en UTC, à côté d'heures locales partout ailleurs).
              const detail =
                event.action === "payment.requested"
                  ? `${operator} · ${formatPhone(transaction.phone_number)} · expire à ${formatTime(transaction.expires_at)} sans code PIN`
                  : timelineDetail(event.detail);
              return (
                <li key={`${event.at}-${index}`} className="flex gap-2.5">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-[5px] size-2.5 shrink-0 rounded-full",
                      event.action === "payment.succeeded"
                        ? "bg-success"
                        : event.action.startsWith("payment.failed") ||
                            event.action === "payment.expired"
                          ? "bg-error"
                          : "bg-current-base",
                    )}
                  />
                  <span className="flex flex-col text-[13px] leading-5">
                    <span className="text-ink font-semibold">
                      {eventText(event.label, event.actor_name)}
                    </span>
                    <span className="text-ink-muted tabular-nums">
                      {formatDateTime(event.at, now)}
                      {detail ? ` · ${detail}` : ""}
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="border-line text-ink-muted flex flex-col gap-1 border-t pt-3 text-xs leading-[18px]">
            <span>
              Clé d’idempotence : <span className="font-mono">{transaction.idempotency_key}</span>
            </span>
            {transaction.bill_lock.locked_by_this_transaction ? (
              <span>
                Facture N° {transaction.bill_lock.bill_reference} verrouillée pendant la transaction
                : aucune seconde demande de paiement possible.
              </span>
            ) : (
              <span>
                Facture N° {transaction.bill_lock.bill_reference} :{" "}
                {billStatus(transaction.bill_lock.bill_status).label.toLowerCase()}, non verrouillée
                par cette transaction.
              </span>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
