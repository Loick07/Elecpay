"use client";

// Écran A3 « Détail d'un utilisateur » (maquette `Utilisateur.dc.html`) : fil d'Ariane, identité
// (état, rôle, téléphone, e-mail, date d'inscription, référence), actions ; à gauche foyers et
// compteurs, transactions récentes ; à droite résumé financier, sessions ouvertes, journal du
// compte. Compte désactivé : bandeau avec la date, l'auteur et le motif.
import { useQuery } from "@tanstack/react-query";
import { UserX } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { AccountBadge } from "@/components/account-badge";
import { type AdminColumn, AdminTable } from "@/components/admin-table";
import { RefreshControl } from "@/components/refresh-control";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { ErrorState, StateBlock } from "@/components/ui/state-block";
import { api, unwrap } from "@/lib/api/client";
import { ApiError, describeError } from "@/lib/api/errors";
import type { components } from "@/lib/api/schema";
import { formatDate, formatDateTime, formatDecimal, formatFcfa, formatPhone } from "@/lib/format";
import { transactionStatus } from "@/lib/status/statuses";

import { TeamPage } from "../shell/team-page";
import { UserActions } from "./user-actions";
import {
  deviceText,
  HOUSEHOLD_ROLE_LABELS,
  isTeamRole,
  OPERATOR_LABELS,
  roleText,
  userReference,
  usersKeys,
} from "./user-labels";
import { UserAvatar } from "./users-screen";

type UserDetailData = components["schemas"]["AdminUserDetail"];
type TransactionLine = components["schemas"]["TransactionLine"];

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="bg-surface-1 border-line flex min-w-0 flex-col gap-3 rounded-md border p-[18px]"
    >
      <h2 className="text-ink text-[15px] leading-[22px] font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Breadcrumb({ name }: { name: string }) {
  return (
    <nav aria-label="Fil d’Ariane" className="text-ink-muted text-[13px] leading-5">
      <Link href="/utilisateurs" className="hover:text-ink underline-offset-4 hover:underline">
        Utilisateurs
      </Link>
      <span aria-hidden="true"> › </span>
      <span aria-current="page" className="text-ink">
        {name}
      </span>
    </nav>
  );
}

export function UserDetail({ id }: { id: number }) {
  const detail = useQuery({
    queryKey: usersKeys.detail(id),
    queryFn: () =>
      unwrap(api.GET("/api/v1/admin/users/{user_id}", { params: { path: { user_id: id } } })),
  });

  if (detail.isPending) {
    return (
      <p role="status" className="text-ink-muted">
        Chargement du compte…
      </p>
    );
  }
  if (detail.isError) {
    const notFound = detail.error instanceof ApiError && detail.error.status === 404;
    return (
      <TeamPage title={notFound ? "Utilisateur introuvable" : "Utilisateur"}>
        {notFound ? (
          <StateBlock
            icon={UserX}
            title="Ce compte n’existe pas"
            description={
              <Link
                href="/utilisateurs"
                className="text-volt-text underline-offset-4 hover:underline"
              >
                Retour à la liste des utilisateurs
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
      user={detail.data}
      updatedAt={detail.dataUpdatedAt}
      refreshing={detail.isFetching}
      onRefresh={() => void detail.refetch()}
    />
  );
}

function Content({
  user,
  updatedAt,
  refreshing,
  onRefresh,
}: {
  user: UserDetailData;
  updatedAt: number;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const now = new Date();
  const team = isTeamRole(user.role);
  const identity = [
    formatPhone(user.phone),
    user.email ?? "pas d’e-mail",
    `inscrit le ${formatDate(user.created_at)}`,
    `ID ${userReference(user.id)}`,
  ].join(" · ");

  const transactionColumns: AdminColumn<TransactionLine>[] = [
    {
      id: "reference",
      header: "Référence",
      cell: (line) => <span className="font-mono">{line.reference}</span>,
    },
    {
      id: "bill",
      header: "Facture",
      cell: (line) =>
        line.household_name
          ? `${line.bill_period_label} · ${line.household_name}`
          : line.bill_period_label,
    },
    { id: "amount", header: "Montant", cell: (line) => formatFcfa(line.amount), align: "right" },
    {
      id: "operator",
      header: "Opérateur",
      cell: (line) =>
        line.payer_id === user.id
          ? (OPERATOR_LABELS[line.operator] ?? line.operator_label)
          : `${OPERATOR_LABELS[line.operator] ?? line.operator_label} · par ${line.payer_name}`,
    },
    {
      id: "status",
      header: "Statut",
      cell: (line) => (
        <span className="flex flex-col items-start gap-0.5">
          <StatusBadge status={transactionStatus(line.status)} />
          <span className="text-ink-muted max-w-56 text-xs leading-4 whitespace-normal">
            {line.failure_reason ?? formatDateTime(line.confirmed_at ?? line.initiated_at, now)}
          </span>
        </span>
      ),
    },
  ];

  return (
    <>
      <Breadcrumb name={user.full_name} />
      {user.deactivation ? (
        <Alert tone="warning">
          Compte désactivé le {formatDateTime(user.deactivation.at, now)}
          {user.deactivation.by ? ` par ${user.deactivation.by}` : ""} · motif :{" "}
          {user.deactivation.reason}. Ses sessions ont été fermées.
        </Alert>
      ) : null}

      <section
        aria-label="Identité"
        className="bg-surface-1 border-line flex flex-wrap items-center gap-4 rounded-md border p-[18px]"
      >
        <UserAvatar name={user.full_name} team={team} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-admin-h1 text-ink">{user.full_name}</h1>
            <AccountBadge active={user.is_active} />
            <span className="text-ink-muted text-[13px]">
              {roleText({ role: user.role, is_delegated_payer: false })}
            </span>
          </div>
          <span className="text-ink-muted text-[13px] leading-5">{identity}</span>
        </div>
        <UserActions user={user} />
      </section>

      <div className="flex justify-end">
        <RefreshControl updatedAt={updatedAt} refreshing={refreshing} onRefresh={onRefresh} />
      </div>

      <div className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-0 flex-[2_1_560px] flex-col gap-3">
          {!team ? (
            <Card title="Foyers et compteurs">
              {user.households.length === 0 ? (
                <p className="text-ink-muted">Aucun foyer pour l’instant.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {user.households.map((home) => (
                    <li
                      key={home.id}
                      className="bg-surface-2 flex flex-col gap-0.5 rounded-[10px] p-3"
                    >
                      <span className="text-ink font-medium">{home.name}</span>
                      <span className="text-ink-muted text-[13px] leading-5">
                        {HOUSEHOLD_ROLE_LABELS[home.role]}
                        {home.meters.map((meter) => (
                          <span key={meter.id}>
                            {" · compteur "}
                            <span className="font-mono">{meter.reference}</span>
                            {` · ${meter.label}`}
                            {meter.subscribed_power_va !== null
                              ? ` · ${formatDecimal(meter.subscribed_power_va / 1000, 1)} kVA`
                              : ""}
                          </span>
                        ))}
                        {home.delegated_payers.length > 0
                          ? ` · payeurs délégués : ${home.delegated_payers.join(", ")}`
                          : ""}
                      </span>
                      <span
                        className={
                          home.unpaid_count > 0
                            ? "text-warning-text text-[13px] font-medium"
                            : "text-success-text text-[13px] font-medium"
                        }
                      >
                        {home.unpaid_count > 0
                          ? `${home.unpaid_count} ${home.unpaid_count > 1 ? "factures" : "facture"} à payer · ${formatFcfa(home.unpaid_amount)}`
                          : "À jour"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}
          <Card title="Transactions récentes">
            {user.recent_transactions.length === 0 ? (
              <p className="text-ink-muted">Aucun paiement pour l’instant.</p>
            ) : (
              <AdminTable<TransactionLine>
                label="Tableau des transactions récentes"
                columns={transactionColumns}
                rows={user.recent_transactions}
                rowKey={(line) => String(line.id)}
                loading={false}
                empty={{ title: "Aucun paiement pour l’instant." }}
              />
            )}
          </Card>
        </div>

        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-3">
          <Card title="Résumé">
            <dl className="flex flex-col gap-2 text-[13px] leading-5 tabular-nums">
              {[
                [`Payé en ${user.summary.year}`, formatFcfa(user.summary.paid_this_year)],
                ["Reste à payer", formatFcfa(user.summary.left_to_pay)],
                [
                  "Paiements non aboutis",
                  `${user.summary.not_completed} sur ${user.summary.attempts}`,
                ],
                [
                  "Moyen préféré",
                  user.summary.preferred_operator
                    ? OPERATOR_LABELS[user.summary.preferred_operator]
                    : "—",
                ],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3">
                  <dt className="text-ink-muted">{label}</dt>
                  <dd className="text-ink font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card title="Sessions ouvertes">
            {user.open_sessions.length === 0 ? (
              <p className="text-ink-muted text-[13px]">Aucune session ouverte.</p>
            ) : (
              <ul className="flex flex-col gap-2 text-[13px] leading-5">
                {user.open_sessions.map((session) => (
                  <li key={session.id} className="flex justify-between gap-3">
                    <span className="text-ink">{deviceText(session.user_agent)}</span>
                    <span className="text-ink-muted">
                      active · {formatDateTime(session.last_activity_at, now)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Journal du compte">
            {user.journal.length === 0 ? (
              <p className="text-ink-muted text-[13px]">Rien au journal pour l’instant.</p>
            ) : (
              <ul className="flex flex-col gap-1.5 text-[13px] leading-5">
                {user.journal.map((line, index) => (
                  <li key={`${line.at}-${index}`}>
                    <span className="text-ink-muted">{formatDateTime(line.at, now)} · </span>
                    <span className="text-ink">{line.label}</span>
                    {line.is_staff_action && line.actor_name ? (
                      <span className="text-ink-muted"> · par {line.actor_name}</span>
                    ) : null}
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
