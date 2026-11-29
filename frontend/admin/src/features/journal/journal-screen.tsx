"use client";

// Écran A10 « Journal d'activité » (maquette `Journal.dc.html`), admin (`view_audit_log`) : toutes les
// actions sensibles de l'équipe, des clients et du système, les plus récentes d'abord.
// - filtres dans l'adresse : type (domaines lus dans l'API, avec leur nombre), auteur (équipe,
//   clients, système), période (du … au …, heure de Brazzaville) ; « Toutes les actions de ce type » et
//   « Toutes ses actions » sur une ligne filtrent par action ou par auteur ;
// - chaque ligne se déplie : état avant / après, adresse IP et navigateur ;
// - LECTURE SEULE : aucun bouton ne modifie ni ne supprime une ligne (l'API n'en a pas, la base
//   l'interdit). « Exporter la période » : après le MVP (DA8.1).
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronDown, ScrollText } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

import { pageSummary } from "@/components/admin-table";
import { FilterChips } from "@/components/list-filters";
import { RefreshControl } from "@/components/refresh-control";
import { Button } from "@/components/ui/button";
import { ErrorState, StateBlock } from "@/components/ui/state-block";
import { api, unwrap } from "@/lib/api/client";
import { describeError } from "@/lib/api/errors";
import type { components } from "@/lib/api/schema";
import { formatDateTime, formatDecimal } from "@/lib/format";
import { eventText } from "@/lib/journal";
import { PAGE_SIZE, useListParams } from "@/lib/list-params";
import { cn } from "@/lib/utils";

import { deviceText } from "../users/user-labels";
import { ACTOR_FILTERS, actorText, entityLink, journalKeys, stateLines } from "./journal-labels";

type Entry = components["schemas"]["JournalEntry"];
type ActorKind = components["schemas"]["ActorKind"];

const FILTERS = ["domain", "action", "actor", "actor_id", "from", "to"] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const fieldClasses =
  "text-admin-body text-ink border-line bg-surface-1 min-h-10 rounded-[10px] border px-3";

export function JournalScreen() {
  const { page, filters, update } = useListParams(FILTERS);
  const ids = useId();
  const actor = (ACTOR_FILTERS.find((option) => option.value === filters.actor)?.value ?? "") as
    "" | ActorKind;
  const actorId = /^\d+$/.test(filters.actor_id) ? Number(filters.actor_id) : undefined;
  const from = DATE.test(filters.from) ? filters.from : "";
  const to = DATE.test(filters.to) ? filters.to : "";
  const params = {
    page,
    domain: filters.domain,
    action: filters.action,
    actor,
    actorId: actorId ?? 0,
    from,
    to,
  };

  const domains = useQuery({
    queryKey: journalKeys.domains,
    queryFn: () => unwrap(api.GET("/api/v1/admin/audit-logs/domains")),
  });
  const journal = useQuery({
    queryKey: journalKeys.list(params),
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/admin/audit-logs", {
          params: {
            query: {
              page,
              size: PAGE_SIZE,
              domain: filters.domain || undefined,
              action: filters.action || undefined,
              actor: actor || undefined,
              actor_id: actorId,
              from: from || undefined,
              to: to || undefined,
            },
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });

  const domainOptions = [
    { value: "", label: "Tout" },
    ...(domains.data ?? []).map((line) => ({
      value: line.domain,
      label: `${line.label} (${formatDecimal(line.count, 0)})`,
    })),
  ];
  const actorName = journal.data?.items.find((entry) => entry.actor?.id === actorId)?.actor
    ?.full_name;
  const actionLabel = journal.data?.items.find((entry) => entry.action === filters.action)?.label;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <FilterChips
          label="Filtrer par type d’action"
          options={domainOptions}
          value={filters.domain}
          onChange={(value) => update({ domain: value, action: null })}
        />
        <RefreshControl
          updatedAt={journal.dataUpdatedAt}
          refreshing={journal.isFetching}
          onRefresh={() => void journal.refetch()}
        />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${ids}-auteur`} className="text-admin-label text-ink-muted">
            Auteur
          </label>
          <select
            id={`${ids}-auteur`}
            value={actor}
            onChange={(event) => update({ actor: event.target.value, actor_id: null })}
            className={fieldClasses}
          >
            {ACTOR_FILTERS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${ids}-du`} className="text-admin-label text-ink-muted">
            Du
          </label>
          <input
            id={`${ids}-du`}
            type="date"
            value={from}
            max={to || undefined}
            onChange={(event) => update({ from: event.target.value })}
            className={fieldClasses}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${ids}-au`} className="text-admin-label text-ink-muted">
            Au
          </label>
          <input
            id={`${ids}-au`}
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => update({ to: event.target.value })}
            className={fieldClasses}
          />
        </div>
        {filters.action ? (
          <Button size="sm" onClick={() => update({ action: null })}>
            Action : {actionLabel ?? filters.action} ✕
          </Button>
        ) : null}
        {actorId ? (
          <Button size="sm" onClick={() => update({ actor_id: null })}>
            Auteur : {actorName ?? `n° ${actorId}`} ✕
          </Button>
        ) : null}
      </div>

      {journal.isError && !journal.data ? (
        <ErrorState
          message={describeError(journal.error).message}
          reference={describeError(journal.error).reference}
          onRetry={() => void journal.refetch()}
          retrying={journal.isFetching}
        />
      ) : journal.isPending ? (
        <p role="status" className="text-ink-muted">
          Chargement du journal…
        </p>
      ) : journal.data.items.length === 0 ? (
        <StateBlock
          icon={ScrollText}
          title="Aucune action pour ces filtres."
          description="Essayez un autre type, un autre auteur ou une autre période."
        />
      ) : (
        <>
          <ol
            aria-label="Journal d’activité"
            className="bg-surface-1 border-line overflow-hidden rounded-md border"
          >
            {journal.data.items.map((entry) => (
              <JournalLine
                key={entry.id}
                entry={entry}
                onAction={() => update({ action: entry.action, domain: entry.domain })}
                onActor={
                  entry.actor ? () => update({ actor_id: String(entry.actor?.id) }) : undefined
                }
              />
            ))}
          </ol>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-ink-muted text-[13px]">
              {pageSummary(journal.data.items.length, page, PAGE_SIZE, journal.data.total)}
            </span>
            <div className="flex gap-2">
              <Button size="sm" disabled={page <= 1} onClick={() => update({ page: page - 1 })}>
                Précédent
              </Button>
              <Button
                size="sm"
                disabled={page * PAGE_SIZE >= journal.data.total}
                onClick={() => update({ page: page + 1 })}
              >
                Suivant
              </Button>
            </div>
          </div>
        </>
      )}
      <p className="text-ink-muted text-[13px] leading-5">
        Durée de conservation du journal : à définir avec la loi congolaise sur la protection des
        données. Export de la période : après le MVP.
      </p>
    </div>
  );
}

function JournalLine({
  entry,
  onAction,
  onActor,
}: {
  entry: Entry;
  onAction: () => void;
  onActor?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const now = new Date();
  const who = actorText(entry);
  const entity = entityLink(entry);
  const before = stateLines(entry.before);
  const after = stateLines(entry.after);

  return (
    <li className="border-line border-b last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-detail`}
        onClick={() => setOpen(!open)}
        className="hover:bg-surface-2 flex min-h-14 w-full flex-wrap items-center gap-3 px-[18px] py-2.5 text-left"
      >
        <span className="text-ink-muted w-28 shrink-0 text-xs leading-[18px] tabular-nums">
          {formatDateTime(entry.at, now)}
        </span>
        <span className="bg-surface-2 text-ink inline-flex h-[22px] min-w-24 shrink-0 items-center justify-center rounded-[6px] px-2 text-[11px] leading-[14px] font-semibold">
          {entry.domain_label}
        </span>
        <span className="min-w-0 flex-[1_1_320px] text-[13px] leading-5">
          <strong className="font-semibold">{who.name}</strong>
          {who.role ? <span className="text-ink-muted"> ({who.role})</span> : null} ·{" "}
          {entry.actor ? entry.label : eventText(entry.label, null)}
          {entity ? <span className="font-mono text-xs"> · {entity.text}</span> : null}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "text-ink-muted size-4 shrink-0 transition-transform motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </button>
      {open ? (
        <div id={`${id}-detail`} className="flex flex-wrap gap-2.5 px-[18px] pb-3.5 lg:pl-[146px]">
          <StateBox title="Avant" tone="before" lines={before} />
          <StateBox title="Après" tone="after" lines={after} />
          <div className="text-ink-muted flex basis-full flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-4">
            <span>
              Adresse IP {entry.ip ?? "inconnue"} · {deviceText(entry.user_agent)}
            </span>
            <span className="font-mono">{entry.action}</span>
            {entity?.href ? (
              <Link href={entity.href} className="text-ink underline-offset-4 hover:underline">
                Ouvrir : {entity.text}
              </Link>
            ) : null}
            <button
              type="button"
              onClick={onAction}
              className="text-ink underline-offset-4 hover:underline"
            >
              Toutes les actions de ce type
            </button>
            {onActor ? (
              <button
                type="button"
                onClick={onActor}
                className="text-ink underline-offset-4 hover:underline"
              >
                Toutes les actions de {who.name}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </li>
  );
}

function StateBox({
  title,
  tone,
  lines,
}: {
  title: string;
  tone: "before" | "after";
  lines: string[] | null;
}) {
  return (
    <div
      className={cn(
        "flex-[1_1_220px] rounded-[10px] px-3 py-2.5",
        tone === "before" ? "bg-error-soft" : "bg-success-soft",
      )}
    >
      <span
        className={cn(
          "block text-[11px] leading-[14px] font-semibold tracking-[0.06em] uppercase",
          tone === "before" ? "text-error-text" : "text-success-text",
        )}
      >
        {title}
      </span>
      <span className="text-ink block font-mono text-xs leading-[18px] [overflow-wrap:anywhere] whitespace-pre-line">
        {lines ? lines.join("\n") : "—"}
      </span>
    </div>
  );
}
