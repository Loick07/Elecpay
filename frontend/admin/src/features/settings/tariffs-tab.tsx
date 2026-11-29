"use client";

// Onglet « Tarifs datés » (maquette A11), toute l'équipe : chaque version (code, prix du kWh, droit à la
// consommation, validité, statut, factures émises avec elle) et les taxes du tarif en vigueur.
// « Programmer un nouveau tarif » : SUPER ADMIN seulement. Nouvelle version DATÉE d'un tarif existant,
// au plus tôt demain ; la version en cours s'arrête à cette date ; une facture prend le tarif en
// vigueur au premier jour de sa période ; les factures émises ne changent JAMAIS. Montants saisis
// convertis en entiers (millièmes de FCFA, points de base) sans nombre à virgule. Inscrit au journal.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";

import { type AdminColumn, AdminTable } from "@/components/admin-table";
import { FieldError, FormDialog, FormDialogButtons } from "@/components/form-dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { inputClasses } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toaster";
import { api, unwrap } from "@/lib/api/client";
import { describeError } from "@/lib/api/errors";
import type { components } from "@/lib/api/schema";
import {
  calendarDate,
  formatApiDate,
  formatCalendarDate,
  formatDecimal,
  formatFcfa,
  formatPercent,
} from "@/lib/format";
import { usePermissions } from "@/lib/permissions/permissions";
import { cn } from "@/lib/utils";
import { normalizeFullName } from "@/lib/validation";

import { parseScaled, scaledText, settingsKeys, tariffState } from "./settings-labels";

type Tariff = components["schemas"]["TariffRow"];

const DAY_MS = 24 * 60 * 60 * 1000;
const BRAZZAVILLE_OFFSET_MS = 60 * 60 * 1000;

/** Aujourd'hui et demain à Brazzaville, au format de l'API (« 2026-11-30 »). */
function brazzavilleDays(now: number): { today: string; tomorrow: string } {
  const local = new Date(now + BRAZZAVILLE_OFFSET_MS);
  const at = (offset: number) => {
    const day = new Date(local.getTime() + offset * DAY_MS);
    return formatApiDate({
      year: day.getUTCFullYear(),
      month: day.getUTCMonth() + 1,
      day: day.getUTCDate(),
    });
  };
  return { today: at(0), tomorrow: at(1) };
}

/** Validité : « depuis le 1er janv. 2026 », « 1er janv. 2025 – 31 déc. 2025 » (fin exclue par l'API). */
export function validityText(tariff: Pick<Tariff, "valid_from" | "valid_to">): string {
  const from = formatCalendarDate(calendarDate(tariff.valid_from));
  if (!tariff.valid_to) return `depuis le ${from}`;
  const end = new Date(`${tariff.valid_to}T00:00:00Z`).getTime() - DAY_MS;
  const last = new Date(end);
  const to = formatCalendarDate({
    year: last.getUTCFullYear(),
    month: last.getUTCMonth() + 1,
    day: last.getUTCDate(),
  });
  return `${from} – ${to}`;
}

const STATE_STYLES = {
  in_force: { text: "En vigueur", classes: "bg-success-soft text-success-text" },
  upcoming: { text: "À venir", classes: "bg-current-soft text-current-text" },
  closed: { text: "Clos", classes: "bg-surface-2 text-ink-muted" },
} as const;

export function TariffsTab() {
  const permissions = usePermissions();
  const canEdit = permissions.can("edit_tariffs");
  const [creating, setCreating] = useState<{ today: string; tomorrow: string } | null>(null);
  const tariffs = useQuery({
    queryKey: settingsKeys.tariffs,
    queryFn: () => unwrap(api.GET("/api/v1/admin/tariffs")),
  });
  const today = tariffs.dataUpdatedAt ? brazzavilleDays(tariffs.dataUpdatedAt).today : "";
  const current = tariffs.data?.find((tariff) => tariff.in_force);

  const columns: AdminColumn<Tariff>[] = [
    {
      id: "code",
      header: "Code",
      cell: (tariff) => (
        <span className="flex flex-col">
          <span className="text-ink font-mono text-xs font-medium">{tariff.code}</span>
          <span className="text-ink-muted text-xs leading-4">{tariff.label}</span>
        </span>
      ),
    },
    {
      id: "price",
      header: "Prix du kWh",
      cell: (tariff) => (
        <span className="font-semibold">
          {formatDecimal(tariff.price_per_kwh_milli / 1000, 3)} FCFA
        </span>
      ),
      align: "right",
    },
    {
      id: "fee",
      header: "Droit à la consommation",
      cell: (tariff) => `${formatFcfa(tariff.fixed_fee_per_month)}/mois`,
      align: "right",
    },
    { id: "validity", header: "Validité", cell: (tariff) => validityText(tariff) },
    {
      id: "state",
      header: "Statut",
      cell: (tariff) => {
        const style = STATE_STYLES[tariffState(tariff, today)];
        return (
          <span className="flex flex-col items-start gap-0.5">
            <span
              className={cn(
                "inline-flex h-[22px] items-center rounded-[6px] px-2 text-[11px] leading-[14px] font-semibold",
                style.classes,
              )}
            >
              {style.text}
            </span>
            {tariff.is_assumption ? (
              <span className="text-warning-text text-xs leading-4">hypothèse à confirmer</span>
            ) : null}
          </span>
        );
      },
    },
    {
      id: "bills",
      header: "Factures émises",
      cell: (tariff) => formatDecimal(tariff.bills, 0),
      align: "right",
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-ink text-[15px] leading-[22px] font-semibold">Tarifs datés</h2>
          <p className="text-ink-muted text-xs leading-4">
            Une facture utilise toujours le tarif en vigueur au premier jour de sa période. Deux
            versions ne se chevauchent jamais, et les factures émises ne changent jamais.
          </p>
        </div>
        {canEdit ? (
          <Button
            size="sm"
            variant="primary"
            disabled={!tariffs.data}
            onClick={() => setCreating(brazzavilleDays(Date.now()))}
          >
            Programmer un nouveau tarif
          </Button>
        ) : (
          <p className="text-admin-label text-ink-muted">
            Modifier les tarifs : super admin seulement.
          </p>
        )}
      </div>
      <AdminTable<Tariff>
        label="Tarifs"
        columns={columns}
        rows={tariffs.data}
        rowKey={(tariff) => String(tariff.id)}
        loading={tariffs.isPending}
        refetching={tariffs.isFetching && !tariffs.isPending}
        error={tariffs.error}
        onRetry={() => void tariffs.refetch()}
        empty={{ title: "Aucun tarif." }}
      />
      {current ? (
        <p className="text-ink-muted text-xs leading-4">
          Taxes du tarif en vigueur : TVA {formatPercent(current.vat_rate_bp / 100)}, C.A.{" "}
          {formatPercent(current.additional_tax_rate_bp / 100)} de la TVA, RAV{" "}
          {formatFcfa(current.audiovisual_fee)} par facture, timbre {formatFcfa(current.stamp_fee)}.
          {current.source_note ? ` Source : ${current.source_note}.` : ""}
        </p>
      ) : null}

      {tariffs.data ? (
        <NewTariffDialog
          days={creating}
          tariffs={tariffs.data}
          onOpenChange={(open) => !open && setCreating(null)}
        />
      ) : null}
    </div>
  );
}

type Draft = {
  code: string;
  label: string;
  price: string;
  fee: string;
  vat: string;
  additional: string;
  audiovisual: string;
  stamp: string;
  validFrom: string;
  assumption: boolean;
  note: string;
};

function draftFrom(tariff: Tariff | undefined, tomorrow: string): Draft {
  return {
    code: tariff?.code ?? "",
    label: tariff?.label ?? "",
    price: tariff ? scaledText(tariff.price_per_kwh_milli, 3) : "",
    fee: tariff ? String(tariff.fixed_fee_per_month) : "",
    vat: tariff ? scaledText(tariff.vat_rate_bp, 2) : "",
    additional: tariff ? scaledText(tariff.additional_tax_rate_bp, 2) : "",
    audiovisual: tariff ? String(tariff.audiovisual_fee) : "",
    stamp: tariff ? String(tariff.stamp_fee) : "",
    validFrom: tomorrow,
    assumption: tariff?.is_assumption ?? true,
    note: "",
  };
}

/** Vérifie la saisie (mêmes règles que le backend) ; erreurs par champ, ou le corps à envoyer. */
export function checkDraft(
  draft: Draft,
  tomorrow: string,
):
  | { errors: Partial<Record<keyof Draft, string>> }
  | { body: components["schemas"]["TariffCreate"] } {
  const errors: Partial<Record<keyof Draft, string>> = {};
  const price = parseScaled(draft.price, 3);
  const fee = parseScaled(draft.fee, 0);
  const vat = parseScaled(draft.vat, 2);
  const additional = parseScaled(draft.additional, 2);
  const audiovisual = parseScaled(draft.audiovisual, 0);
  const stamp = parseScaled(draft.stamp, 0);
  const label = normalizeFullName(draft.label);
  const note = normalizeFullName(draft.note);
  if (!draft.code) errors.code = "Choisissez le tarif à faire évoluer.";
  if ([...label].length < 3) errors.label = "Libellé trop court : 3 caractères minimum.";
  if (price === null || price === 0) {
    errors.price = "Prix invalide : un nombre positif, 3 décimales au plus (ex. 49,08).";
  }
  if (fee === null) errors.fee = "Montant invalide : un nombre entier de FCFA.";
  if (vat === null || vat > 10_000)
    errors.vat = "Taux invalide : de 0 à 100 %, 2 décimales au plus.";
  if (additional === null || additional > 10_000) {
    errors.additional = "Taux invalide : de 0 à 100 %, 2 décimales au plus.";
  }
  if (audiovisual === null) errors.audiovisual = "Montant invalide : un nombre entier de FCFA.";
  if (stamp === null) errors.stamp = "Montant invalide : un nombre entier de FCFA.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.validFrom) || draft.validFrom < tomorrow) {
    errors.validFrom =
      "Un nouveau tarif démarre au plus tôt demain : les tarifs passés ne changent pas.";
  }
  if ([...note].length < 5) errors.note = "Indiquez la source (5 caractères minimum).";
  if (Object.keys(errors).length > 0) return { errors };
  return {
    body: {
      code: draft.code,
      label,
      price_per_kwh_milli: price!,
      fixed_fee_per_month: fee!,
      vat_rate_bp: vat!,
      additional_tax_rate_bp: additional!,
      audiovisual_fee: audiovisual!,
      stamp_fee: stamp!,
      valid_from: draft.validFrom,
      is_assumption: draft.assumption,
      source_note: note,
    },
  };
}

function NewTariffDialog({
  days,
  tariffs,
  onOpenChange,
}: {
  days: { today: string; tomorrow: string } | null;
  tariffs: readonly Tariff[];
  onOpenChange: (open: boolean) => void;
}) {
  const id = useId();
  const toast = useToast();
  const queryClient = useQueryClient();
  const codes = [...new Set(tariffs.map((tariff) => tariff.code))];
  const latestOf = (code: string) =>
    tariffs
      .filter((tariff) => tariff.code === code)
      .sort((a, b) => b.valid_from.localeCompare(a.valid_from))[0];
  const [draft, setDraft] = useState<Draft>(() => draftFrom(undefined, ""));
  const [errors, setErrors] = useState<Partial<Record<keyof Draft, string>>>({});
  const action = useMutation({
    mutationFn: (body: components["schemas"]["TariffCreate"]) =>
      unwrap(api.POST("/api/v1/admin/tariffs", { body })),
    onSuccess: (rows, body) => {
      queryClient.setQueryData(settingsKeys.tariffs, rows);
      onOpenChange(false);
      toast(
        `Nouveau tarif ${body.code} programmé à partir du ${formatCalendarDate(calendarDate(body.valid_from))}. Les factures déjà émises ne changent pas.`,
      );
    },
  });
  const open = days !== null;
  const { reset } = action;
  useEffect(() => {
    if (days) {
      setDraft(draftFrom(latestOf(codes[0] ?? ""), days.tomorrow));
      setErrors({});
      reset();
    }
    // Seulement à l'ouverture (`days` change) : la saisie n'est pas réécrite pendant la frappe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, reset]);
  const failure = action.error ? describeError(action.error) : null;
  const set =
    (key: keyof Draft) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setDraft((current) => ({ ...current, [key]: event.target.value }));

  const input = (
    key: keyof Draft,
    label: string,
    extra: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={`${id}-${key}`} className="text-admin-label text-ink-muted">
        {label}
      </label>
      <input
        id={`${id}-${key}`}
        value={draft[key] as string}
        onChange={set(key)}
        aria-invalid={errors[key] ? true : undefined}
        aria-describedby={errors[key] ? `${id}-${key}-erreur` : undefined}
        className={inputClasses}
        {...extra}
      />
      <FieldError id={`${id}-${key}-erreur`} message={errors[key]} />
    </div>
  );

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      busy={action.isPending}
      title="Programmer un nouveau tarif"
      firstFieldId={`${id}-code`}
      description={
        <p>
          Nouvelle version datée d’un tarif existant, au plus tôt demain. La version en cours
          s’arrête à cette date. Une facture prend le tarif en vigueur au premier jour de sa période
          : les factures déjà émises ne changent jamais.
        </p>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-3.5"
        onSubmit={(event) => {
          event.preventDefault();
          const checked = checkDraft(draft, days?.tomorrow ?? "");
          if ("errors" in checked) {
            setErrors(checked.errors);
            return;
          }
          setErrors({});
          action.mutate(checked.body);
        }}
      >
        {failure ? (
          <Alert tone="error" reference={failure.reference}>
            {failure.message}
          </Alert>
        ) : null}
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={`${id}-code`} className="text-admin-label text-ink-muted">
            Tarif à faire évoluer
          </label>
          <select
            id={`${id}-code`}
            value={draft.code}
            onChange={(event) =>
              setDraft({
                ...draftFrom(latestOf(event.target.value), draft.validFrom),
                note: draft.note,
              })
            }
            className={inputClasses}
          >
            {codes.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </div>
        {input("label", "Libellé")}
        <div className="grid gap-3 sm:grid-cols-2">
          {input("price", "Prix du kWh (FCFA)", { inputMode: "decimal" })}
          {input("fee", "Droit à la consommation (FCFA par mois)", { inputMode: "numeric" })}
          {input("vat", "TVA (%)", { inputMode: "decimal" })}
          {input("additional", "C.A. (% de la TVA)", { inputMode: "decimal" })}
          {input("audiovisual", "RAV (FCFA par facture)", { inputMode: "numeric" })}
          {input("stamp", "Timbre (FCFA)", { inputMode: "numeric" })}
        </div>
        {input("validFrom", "À partir du", { type: "date", min: days?.tomorrow })}
        <label className="text-admin-body text-ink flex items-center gap-2.5">
          <input
            type="checkbox"
            checked={draft.assumption}
            onChange={(event) =>
              setDraft((current) => ({ ...current, assumption: event.target.checked }))
            }
            className="accent-volt size-4"
          />
          Hypothèse à confirmer sur de vraies factures
        </label>
        {input("note", "Source (obligatoire) : arrêté, facture vérifiée…")}
        <FormDialogButtons
          busy={action.isPending}
          confirm="Programmer le tarif"
          pending="Enregistrement…"
        />
      </form>
    </FormDialog>
  );
}
