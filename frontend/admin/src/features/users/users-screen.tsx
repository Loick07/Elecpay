"use client";

// Écran A2 « Utilisateurs » (maquette `Utilisateurs.dc.html`) : « 1 284 comptes · 1 271 actifs »,
// export CSV (admin, avec les filtres), recherche nom ou téléphone (au moins 3 chiffres pour un
// numéro), filtres par type de compte et par état, tableau (utilisateur, rôle, foyers, factures
// impayées, dernière connexion, statut), 20 lignes par page ; une ligne ouvre le détail (A3).
// Page et filtres dans l'adresse ; numéros masqués pour le support (fait par le serveur).
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { AccountBadge } from "@/components/account-badge";
import { type AdminColumn, AdminTable } from "@/components/admin-table";
import { ExportCsvButton } from "@/components/export-csv-button";
import { FilterChips, SearchField } from "@/components/list-filters";
import { RefreshControl } from "@/components/refresh-control";
import { api, unwrap } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";
import { formatDateTime, formatDecimal, formatPhone } from "@/lib/format";
import { PAGE_SIZE, useListParams } from "@/lib/list-params";
import { cn } from "@/lib/utils";

import { initials } from "../shell/sidebar";
import { TeamPage } from "../shell/team-page";
import { isTeamRole, roleText, searchHint, unpaidText, usersKeys } from "./user-labels";

type UserRow = components["schemas"]["AdminUserRow"];
type UserKind = components["schemas"]["UserKind"];
type AccountStatus = components["schemas"]["AccountStatus"];

const FILTERS = ["q", "kind", "status"] as const;
const KINDS: readonly { value: "" | UserKind; label: string }[] = [
  { value: "", label: "Tous" },
  { value: "client", label: "Clients" },
  { value: "delegated_payer", label: "Payeurs délégués" },
  { value: "team", label: "Équipe ElecPay" },
];
const STATUSES: readonly { value: "" | AccountStatus; label: string }[] = [
  { value: "", label: "Tous les états" },
  { value: "active", label: "Actifs" },
  { value: "disabled", label: "Désactivés" },
];
const UNPAID_CLASSES = {
  none: "text-ink-faint",
  warning: "text-warning-text font-medium",
  error: "text-error-text font-medium",
} as const;

function pick<V extends string>(options: readonly { value: V }[], raw: string): V {
  return (options.find((option) => option.value === raw)?.value ?? "") as V;
}

export function UserAvatar({ name, team }: { name: string; team: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-full text-xs leading-4 font-semibold",
        team ? "bg-volt-soft text-volt-text" : "bg-current-soft text-current-text",
      )}
    >
      {initials(name)}
    </span>
  );
}

export function UsersScreen() {
  const { page, filters, update } = useListParams(FILTERS);
  const kind = pick(KINDS, filters.kind);
  const accountStatus = pick(STATUSES, filters.status);
  const q = searchHint(filters.q) ? "" : filters.q;
  const [hint, setHint] = useState<string | null>(null);
  const params = { page, q, kind, status: accountStatus };

  const users = useQuery({
    queryKey: usersKeys.list(params),
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/admin/users", {
          params: {
            query: {
              page,
              size: PAGE_SIZE,
              q: q || undefined,
              kind: kind || undefined,
              status: accountStatus || undefined,
            },
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });
  const now = new Date();

  const columns: AdminColumn<UserRow>[] = [
    {
      id: "user",
      header: "Utilisateur",
      cell: (user) => (
        <span className="flex items-center gap-2.5">
          <UserAvatar name={user.full_name} team={isTeamRole(user.role)} />
          <span className="flex flex-col">
            <span className="text-admin-body text-ink font-medium">{user.full_name}</span>
            <span className="text-ink-muted text-xs leading-4">{formatPhone(user.phone)}</span>
          </span>
        </span>
      ),
    },
    { id: "role", header: "Rôle", cell: roleText },
    {
      id: "homes",
      header: "Foyers",
      cell: (user) => (isTeamRole(user.role) ? "—" : user.households),
      align: "right",
    },
    {
      id: "unpaid",
      header: "Factures impayées",
      cell: (user) => {
        const unpaid = unpaidText(user.unpaid);
        return <span className={UNPAID_CLASSES[unpaid.tone]}>{unpaid.text}</span>;
      },
    },
    {
      id: "last",
      header: "Dernière connexion",
      cell: (user) => (
        <span className="text-ink-muted">
          {user.last_login_at ? formatDateTime(user.last_login_at, now) : "Jamais connecté"}
        </span>
      ),
    },
    { id: "status", header: "Statut", cell: (user) => <AccountBadge active={user.is_active} /> },
  ];

  return (
    <TeamPage
      title="Utilisateurs"
      description={
        users.data
          ? `${formatDecimal(users.data.accounts, 0)} comptes · ${formatDecimal(
              users.data.active_accounts,
              0,
            )} actifs`
          : undefined
      }
      actions={
        <>
          <RefreshControl
            updatedAt={users.dataUpdatedAt}
            refreshing={users.isFetching}
            onRefresh={() => void users.refetch()}
          />
          <ExportCsvButton
            path="/api/v1/admin/users/export.csv"
            query={{
              q: q || undefined,
              kind: kind || undefined,
              status: accountStatus || undefined,
            }}
            fallbackName="utilisateurs.csv"
          />
        </>
      }
    >
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <SearchField
            label="Rechercher un utilisateur"
            placeholder="Nom ou téléphone"
            value={filters.q}
            onSearch={(next) => {
              const problem = searchHint(next);
              setHint(problem);
              if (!problem) update({ q: next });
            }}
          />
          <FilterChips
            label="Filtrer par type de compte"
            options={KINDS}
            value={kind}
            onChange={(value) => update({ kind: value })}
          />
          <FilterChips
            label="Filtrer par état du compte"
            options={STATUSES}
            value={accountStatus}
            onChange={(value) => update({ status: value })}
          />
        </div>
        <p aria-live="polite" className="text-admin-label text-warning-text min-h-4">
          {hint}
        </p>
      </div>

      <AdminTable<UserRow>
        label="Utilisateurs"
        columns={columns}
        rows={users.data?.items}
        rowKey={(user) => String(user.id)}
        rowHref={(user) => `/utilisateurs/${user.id}`}
        loading={users.isPending}
        refetching={users.isFetching && !users.isPending}
        error={users.error}
        onRetry={() => void users.refetch()}
        empty={{
          title: "Aucun utilisateur ne correspond à cette recherche.",
          description: "Essayez un autre nom, un autre numéro ou un autre filtre.",
        }}
        pagination={
          users.data
            ? {
                page,
                size: PAGE_SIZE,
                total: users.data.total,
                onPageChange: (next) => update({ page: next }),
              }
            : undefined
        }
      />
    </TeamPage>
  );
}
