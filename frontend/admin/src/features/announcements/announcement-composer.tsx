"use client";

// « Nouvelle annonce » (maquette A9) — admin (`send_announcement`) :
// - destinataires : tous les clients, factures en retard, un quartier (liste des quartiers connus),
//   un client (recherche par nom ou téléphone) ; le NOMBRE de destinataires est lu à l'API
//   (`/announcements/audience`) et affiché AVANT l'envoi ;
// - titre et message aux limites du backend (elles font foi sur la maquette) ; aperçu sur un téléphone ;
// - « Envoyer » : confirmation (une annonce envoyée ne se retire pas), puis envoi immédiat ;
//   « Programmer » : de 5 minutes à 90 jours, heure de Brazzaville ; annulable tant qu'elle n'est pas
//   partie (liste des annonces). Chaque envoi est inscrit au journal par le backend.
// Push sur le téléphone : phase 2 (dit sous l'aperçu).
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Megaphone, Search } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { type UseFormRegisterReturn, useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { inputClasses } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toaster";
import { api, unwrap } from "@/lib/api/client";
import { ApiError, describeError, fieldErrors } from "@/lib/api/errors";
import type { components } from "@/lib/api/schema";
import { formatDateTime, formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { normalizeFullName } from "@/lib/validation";

import {
  announcementsKeys,
  AUDIENCES,
  BODY_LIMITS,
  brazzavilleToUtc,
  clientsText,
  MAX_DELAY_MS,
  MIN_DELAY_MS,
  scheduleError,
  TITLE_LIMITS,
  utcToBrazzaville,
} from "./announcement-labels";

type Audience = components["schemas"]["Audience"];
type Client = { id: number; name: string; phone: string };

const SEARCH_DELAY_MS = 400;

function textField(label: "Titre" | "Message", limits: { min: number; max: number }) {
  return z
    .string()
    .transform(normalizeFullName)
    .superRefine((value, context) => {
      const length = [...value].length;
      const message =
        length === 0
          ? `Indiquez le ${label.toLowerCase()}.`
          : length < limits.min
            ? `${label} trop court : ${limits.min} caractères minimum.`
            : length > limits.max
              ? `${label} trop long : ${limits.max} caractères maximum.`
              : null;
      if (message) context.addIssue({ code: "custom", message });
    });
}

const schema = z.object({
  title: textField("Titre", TITLE_LIMITS),
  body: textField("Message", BODY_LIMITS),
});
type Values = z.output<typeof schema>;

/** Nombre de destinataires d'une cible, si l'annonce partait maintenant. */
function useAudience(audience: Audience, target: { district?: string; userId?: number }) {
  const ready =
    (audience !== "district" || Boolean(target.district)) &&
    (audience !== "client" || Boolean(target.userId));
  return useQuery({
    queryKey: announcementsKeys.audience(audience, target.district ?? target.userId ?? null),
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/admin/announcements/audience", {
          params: {
            query: { audience, district: target.district, user_id: target.userId },
          },
        }),
      ),
    enabled: ready,
  });
}

export function AnnouncementComposer() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const ids = useId();
  const [audience, setAudience] = useState<Audience>("all");
  const [district, setDistrict] = useState("");
  const [client, setClient] = useState<Client | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const [when, setWhen] = useState("");
  // Bornes du champ, calculées au clic sur « Programmer » (jamais pendant l'affichage).
  const [bounds, setBounds] = useState({ min: "", max: "" });
  const [whenError, setWhenError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Values | null>(null);

  const form = useForm<z.input<typeof schema>, unknown, Values>({
    resolver: zodResolver(schema),
    defaultValues: { title: "", body: "" },
  });
  const title = useWatch({ control: form.control, name: "title" }) ?? "";
  const body = useWatch({ control: form.control, name: "body" }) ?? "";

  const all = useAudience("all", {});
  const overdue = useAudience("overdue", {});
  const chosen = useAudience(audience, {
    district: audience === "district" ? district || undefined : undefined,
    userId: audience === "client" ? client?.id : undefined,
  });
  const recipients = chosen.data?.recipients;
  const districts = useQuery({
    queryKey: announcementsKeys.districts,
    queryFn: () => unwrap(api.GET("/api/v1/admin/announcements/districts")),
    enabled: audience === "district",
  });

  const create = useMutation({
    mutationFn: (payload: Values & { scheduled_at?: string }) =>
      unwrap(
        api.POST("/api/v1/admin/announcements", {
          body: {
            title: payload.title,
            body: payload.body,
            audience,
            district: audience === "district" ? district : null,
            user_id: audience === "client" ? (client?.id ?? null) : null,
            scheduled_at: payload.scheduled_at ?? null,
          },
        }),
      ),
    onSuccess: async (row) => {
      toast(
        row.status === "sent"
          ? `Annonce envoyée à ${clientsText(row.recipients ?? 0)}.`
          : `Annonce programmée pour le ${formatDateTime(row.scheduled_at ?? new Date(), new Date())}.`,
      );
      form.reset({ title: "", body: "" });
      setScheduling(false);
      setWhen("");
      await queryClient.invalidateQueries({ queryKey: announcementsKeys.all });
    },
    onError: (error) => {
      if (!(error instanceof ApiError)) return;
      const fields = fieldErrors(error);
      if (fields.title) form.setError("title", { message: fields.title });
      if (fields.body) form.setError("body", { message: fields.body });
    },
  });

  const chipCount = (value: Audience): number | undefined =>
    value === "all"
      ? all.data?.recipients
      : value === "overdue"
        ? overdue.data?.recipients
        : value === audience
          ? recipients
          : undefined;
  const canSend = recipients !== undefined && recipients > 0;
  const failure =
    create.error && !form.formState.errors.title && !form.formState.errors.body
      ? describeError(create.error)
      : null;

  function schedule(values: Values) {
    const instant = brazzavilleToUtc(when);
    const error = scheduleError(instant, new Date());
    setWhenError(error);
    if (error || !instant) return;
    create.mutate({ ...values, scheduled_at: instant.toISOString() });
  }

  return (
    <section
      aria-labelledby={`${ids}-titre`}
      className="bg-surface-1 border-line flex min-w-0 flex-[2_1_520px] flex-wrap gap-5 rounded-md border p-5"
    >
      <form
        noValidate
        className="flex min-w-0 flex-[1_1_320px] flex-col gap-3.5"
        onSubmit={(event) =>
          void form.handleSubmit((values) => {
            if (scheduling) schedule(values);
            else setConfirming(values);
          })(event)
        }
      >
        <h2 id={`${ids}-titre`} className="text-ink text-[15px] leading-[22px] font-semibold">
          Nouvelle annonce
        </h2>
        {failure ? (
          <Alert tone="error" reference={failure.reference}>
            {failure.message}
          </Alert>
        ) : null}

        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-ink mb-1.5 text-[13px] leading-5 font-medium">
            Destinataires
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {AUDIENCES.map((option) => {
              const on = option.value === audience;
              const count = chipCount(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setAudience(option.value);
                    create.reset();
                  }}
                  className={cn(
                    "text-ink min-h-9 rounded-full border px-3 text-[13px] leading-5 font-medium",
                    on ? "border-volt bg-volt-soft" : "border-line bg-surface-1",
                  )}
                >
                  {option.label}
                  {count !== undefined ? ` · ${count}` : ""}
                </button>
              );
            })}
          </div>
          <p className="text-ink-muted text-xs leading-4">
            {AUDIENCES.find((option) => option.value === audience)?.hint}
          </p>
          {audience === "district" ? (
            <div className="flex flex-col gap-1.5 pt-1">
              <label htmlFor={`${ids}-quartier`} className="text-admin-label text-ink-muted">
                Quartier
              </label>
              <select
                id={`${ids}-quartier`}
                value={district}
                onChange={(event) => setDistrict(event.target.value)}
                className={inputClasses}
              >
                <option value="">Choisissez un quartier</option>
                {(districts.data ?? []).map((line) => (
                  <option key={line.district} value={line.district}>
                    {line.district} ({line.households} {line.households > 1 ? "foyers" : "foyer"})
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {audience === "client" ? <ClientPicker client={client} onPick={setClient} /> : null}
          <p role="status" className="text-ink text-[13px] leading-5 font-medium">
            {recipients !== undefined
              ? `${clientsText(recipients)} ${recipients > 1 ? "la recevraient" : "la recevrait"} maintenant.`
              : chosen.isFetching
                ? "Calcul des destinataires…"
                : audience === "district"
                  ? "Choisissez un quartier pour connaître le nombre de destinataires."
                  : audience === "client"
                    ? "Choisissez un client."
                    : ""}
          </p>
        </fieldset>

        <TextInput
          id={`${ids}-objet`}
          label="Titre"
          limits={TITLE_LIMITS}
          error={form.formState.errors.title?.message}
          length={[...title].length}
          register={form.register("title")}
        />
        <TextInput
          id={`${ids}-message`}
          label="Message"
          multiline
          limits={BODY_LIMITS}
          error={form.formState.errors.body?.message}
          length={[...body].length}
          register={form.register("body")}
        />

        {scheduling ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-quand`} className="text-admin-label text-ink-muted">
              Date et heure de l’envoi (heure de Brazzaville)
            </label>
            <input
              id={`${ids}-quand`}
              type="datetime-local"
              value={when}
              min={bounds.min}
              max={bounds.max}
              aria-invalid={whenError ? true : undefined}
              aria-describedby={`${ids}-quand-aide${whenError ? ` ${ids}-quand-erreur` : ""}`}
              onChange={(event) => {
                setWhen(event.target.value);
                setWhenError(null);
              }}
              className={inputClasses}
            />
            <p id={`${ids}-quand-aide`} className="text-admin-label text-ink-muted">
              De 5 minutes à 90 jours. Les destinataires sont comptés au moment de l’envoi.
            </p>
            {whenError ? (
              <p id={`${ids}-quand-erreur`} className="text-admin-label text-error-text">
                {whenError}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          {scheduling ? (
            <>
              <Button
                type="submit"
                size="sm"
                variant="primary"
                loading={create.isPending}
                loadingLabel="Programmation…"
              >
                Programmer l’envoi
              </Button>
              <Button type="button" size="sm" onClick={() => setScheduling(false)}>
                Envoyer maintenant plutôt
              </Button>
            </>
          ) : (
            <>
              <Button
                type="submit"
                size="sm"
                variant="primary"
                disabled={!canSend}
                loading={create.isPending}
                loadingLabel="Envoi…"
              >
                {recipients !== undefined ? `Envoyer à ${clientsText(recipients)}` : "Envoyer"}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  const now = Date.now();
                  setBounds({
                    min: utcToBrazzaville(new Date(now + MIN_DELAY_MS)),
                    max: utcToBrazzaville(new Date(now + MAX_DELAY_MS)),
                  });
                  setScheduling(true);
                  if (!when) setWhen(utcToBrazzaville(new Date(now + 60 * 60 * 1000)));
                }}
              >
                Programmer
              </Button>
            </>
          )}
        </div>
      </form>

      <div className="flex min-w-0 flex-[0_1_280px] flex-col gap-2">
        <span className="text-admin-label text-ink-muted">Aperçu dans l’application</span>
        <div data-theme="dark" className="bg-bg text-ink rounded-[24px] px-3 py-4">
          <div className="bg-surface-1 flex gap-2.5 rounded-[16px] p-3">
            <span className="bg-current-soft text-current-text grid size-9 shrink-0 place-items-center rounded-[12px]">
              <Megaphone aria-hidden="true" className="size-[18px]" />
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[14px] leading-5 font-semibold [overflow-wrap:anywhere]">
                {title.trim() || "Titre de l’annonce"}
              </span>
              <span className="text-ink-muted text-xs leading-[18px] [overflow-wrap:anywhere]">
                {body.trim() || "Le message apparaît ici, tel que les clients le liront."}
              </span>
              <span className="text-ink-faint text-[11px] leading-[14px]">
                ElecPay · maintenant
              </span>
            </span>
          </div>
        </div>
        <p className="text-ink-faint text-xs leading-4">
          Notifications push sur le téléphone : phase 2. Pour l’instant, l’annonce apparaît dans
          l’écran Notifications de l’application.
        </p>
      </div>

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={`Envoyer l’annonce à ${clientsText(recipients ?? 0)} ?`}
        description={
          <>
            <p>« {confirming?.title} »</p>
            <p>
              Chaque destinataire la trouvera tout de suite dans l’écran Notifications de
              l’application. Une annonce envoyée ne peut pas être retirée.
            </p>
          </>
        }
        confirmLabel="Envoyer maintenant"
        pendingLabel="Envoi…"
        onConfirm={async () => {
          if (confirming) await create.mutateAsync(confirming);
        }}
      />
    </section>
  );
}

function TextInput({
  id,
  label,
  limits,
  error,
  length,
  multiline = false,
  register,
}: {
  id: string;
  label: string;
  limits: { min: number; max: number };
  error?: string;
  length: number;
  multiline?: boolean;
  register: UseFormRegisterReturn;
}) {
  const describedBy = `${id}-aide${error ? ` ${id}-erreur` : ""}`;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-ink text-[13px] leading-5 font-medium">
        {label}
      </label>
      {multiline ? (
        <textarea
          id={id}
          rows={4}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(inputClasses, "min-h-24 resize-y py-2.5")}
          {...register}
        />
      ) : (
        <input
          id={id}
          type="text"
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={inputClasses}
          {...register}
        />
      )}
      <p id={`${id}-aide`} className="text-admin-label text-ink-muted flex justify-between gap-3">
        <span>
          {limits.min} à {limits.max} caractères.
        </span>
        <span className={cn("tabular-nums", length > limits.max && "text-error-text")}>
          {length} / {limits.max}
        </span>
      </p>
      {error ? (
        <p id={`${id}-erreur`} className="text-admin-label text-error-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Choix d'un client actif : recherche par nom ou téléphone (3 chiffres au moins pour un numéro). */
function ClientPicker({
  client,
  onPick,
}: {
  client: Client | null;
  onPick: (client: Client | null) => void;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);
  const results = useQuery({
    queryKey: ["admin", "announcements", "clients", query],
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/admin/users", {
          params: { query: { q: query, kind: "client", status: "active", size: 5 } },
        }),
      ),
    enabled: query.length >= 2,
  });

  if (client) {
    return (
      <div className="border-line flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3 py-2">
        <span className="text-[13px] leading-5">
          <span className="text-ink font-medium">{client.name}</span>
          <span className="text-ink-muted"> · {formatPhone(client.phone)}</span>
        </span>
        <Button type="button" size="sm" onClick={() => onPick(null)}>
          Changer de client
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5 pt-1">
      <label htmlFor={`${id}-client`} className="text-admin-label text-ink-muted">
        Client (nom ou téléphone)
      </label>
      <div className="relative">
        <Search
          aria-hidden="true"
          className="text-ink-muted absolute top-1/2 left-3 size-4 -translate-y-1/2"
        />
        <input
          id={`${id}-client`}
          type="search"
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
          className={cn(inputClasses, "pl-9")}
        />
      </div>
      {results.data ? (
        results.data.items.length === 0 ? (
          <p className="text-ink-muted text-xs leading-4">Aucun client actif ne correspond.</p>
        ) : (
          <ul aria-label="Clients trouvés" className="flex flex-col gap-1">
            {results.data.items.map((user) => (
              <li key={user.id}>
                <button
                  type="button"
                  onClick={() => onPick({ id: user.id, name: user.full_name, phone: user.phone })}
                  className="hover:bg-surface-2 border-line w-full rounded-[10px] border px-3 py-2 text-left text-[13px] leading-5"
                >
                  <span className="text-ink font-medium">{user.full_name}</span>
                  <span className="text-ink-muted"> · {formatPhone(user.phone)}</span>
                </button>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}
