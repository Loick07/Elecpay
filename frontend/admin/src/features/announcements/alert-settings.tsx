"use client";

// « Alertes automatiques » (maquette A9) : envoyées par le système, sans action de l'équipe.
// - trois interrupteurs, ceux que l'API permet de couper POUR TOUTE LA PLATEFORME : échéance proche,
//   facture en retard, consommation inhabituelle (admin). Couper demande une confirmation (plus aucun
//   client ne la reçoit ; une facture échue passe quand même « en retard ») ; rallumer, non ;
// - les autres alertes de la maquette (nouvelle facture, paiement, invitation) partent TOUJOURS :
//   montrées comme telles, sans interrupteur qui ne ferait rien ;
// - le support voit l'état, sans pouvoir le changer. Chaque changement est inscrit au journal.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Alert } from "@/components/ui/alert";
import { ErrorState } from "@/components/ui/state-block";
import { useToast } from "@/components/ui/toaster";
import { api, unwrap } from "@/lib/api/client";
import { describeError } from "@/lib/api/errors";
import type { components } from "@/lib/api/schema";
import { formatDateTime } from "@/lib/format";
import { usePermissions } from "@/lib/permissions/permissions";
import { cn } from "@/lib/utils";

import { ALWAYS_SENT, announcementsKeys, SWITCHABLE_ALERTS } from "./announcement-labels";

type Settings = components["schemas"]["AlertSettingsPublic"];
type Key = (typeof SWITCHABLE_ALERTS)[number]["key"];

export function AlertSettingsCard() {
  const permissions = usePermissions();
  const queryClient = useQueryClient();
  const toast = useToast();
  const canChange = permissions.hasLevel("admin");
  const [turningOff, setTurningOff] = useState<Key | null>(null);

  const settings = useQuery({
    queryKey: announcementsKeys.alerts,
    queryFn: () => unwrap(api.GET("/api/v1/admin/alert-settings")),
  });
  const save = useMutation({
    mutationFn: (next: Pick<Settings, Key>) =>
      unwrap(api.PUT("/api/v1/admin/alert-settings", { body: next })),
    onSuccess: (saved) => queryClient.setQueryData(announcementsKeys.alerts, saved),
  });

  function change(key: Key, on: boolean) {
    if (!settings.data) return Promise.resolve();
    const current = settings.data;
    const label = SWITCHABLE_ALERTS.find((alert) => alert.key === key)?.label ?? key;
    return save
      .mutateAsync({
        due_soon: current.due_soon,
        overdue: current.overdue,
        high_consumption: current.high_consumption,
        [key]: on,
      })
      .then(() =>
        toast(`Alerte « ${label} » ${on ? "activée" : "coupée"} pour toute la plateforme.`),
      );
  }

  const now = new Date();
  const failure = save.error && turningOff === null ? describeError(save.error) : null;
  const offLabel = SWITCHABLE_ALERTS.find((alert) => alert.key === turningOff)?.label;

  return (
    <section
      aria-labelledby="alertes-titre"
      className="bg-surface-1 border-line flex min-w-0 flex-[1_1_320px] flex-col overflow-hidden rounded-md border"
    >
      <div className="px-[18px] pt-4 pb-2">
        <h2 id="alertes-titre" className="text-ink text-[15px] leading-[22px] font-semibold">
          Alertes automatiques
        </h2>
        <p className="text-ink-muted text-xs leading-4">
          Envoyées par le système, sans action de l’équipe
        </p>
      </div>
      {failure ? (
        <div className="px-[18px] pb-2">
          <Alert tone="error" reference={failure.reference}>
            {failure.message}
          </Alert>
        </div>
      ) : null}
      {settings.isError ? (
        <div className="px-[18px] pb-4">
          <ErrorState
            message={describeError(settings.error).message}
            reference={describeError(settings.error).reference}
            onRetry={() => void settings.refetch()}
            retrying={settings.isFetching}
          />
        </div>
      ) : (
        <ul>
          {SWITCHABLE_ALERTS.map((alert) => {
            const on = settings.data?.[alert.key] ?? false;
            return (
              <li key={alert.key} className="border-line border-t">
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  disabled={!canChange || !settings.data || save.isPending}
                  onClick={() => (on ? setTurningOff(alert.key) : void change(alert.key, true))}
                  className="flex min-h-14 w-full items-center gap-3 px-[18px] py-2 text-left disabled:cursor-default"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-ink text-[13px] leading-5 font-medium">
                      {alert.label}
                    </span>
                    <span className="text-ink-muted text-xs leading-4">
                      {alert.when} · {on ? "activée" : "coupée"}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "relative h-6 w-10 shrink-0 rounded-full",
                      on ? "bg-volt" : "bg-surface-3",
                      !canChange && "opacity-60",
                    )}
                  >
                    <span
                      className={cn(
                        "absolute top-[3px] size-[18px] rounded-full",
                        on ? "bg-on-volt left-[19px]" : "bg-surface-1 left-[3px]",
                      )}
                    />
                  </span>
                </button>
              </li>
            );
          })}
          {ALWAYS_SENT.map((alert) => (
            <li
              key={alert.label}
              className="border-line flex min-h-14 items-center gap-3 border-t px-[18px] py-2"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-ink text-[13px] leading-5 font-medium">{alert.label}</span>
                <span className="text-ink-muted text-xs leading-4">{alert.when}</span>
              </span>
              <span className="text-ink-muted text-xs leading-4">Toujours envoyée</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-ink-muted border-line border-t px-[18px] py-3 text-xs leading-4">
        {canChange ? "" : "Réglage réservé aux administrateurs. "}
        Les réglages de chaque client (écran Alertes de l’application) s’appliquent en plus.
        {settings.data?.updated_at
          ? ` Modifié le ${formatDateTime(settings.data.updated_at, now)}${
              settings.data.updated_by ? ` par ${settings.data.updated_by}` : ""
            }.`
          : ""}
      </p>

      <ConfirmDialog
        open={turningOff !== null}
        onOpenChange={(open) => {
          if (!open) {
            setTurningOff(null);
            save.reset();
          }
        }}
        variant="danger"
        title={`Couper l’alerte « ${offLabel ?? ""} » pour toute la plateforme ?`}
        description={
          <p>
            Plus aucun client ne la recevra, quels que soient ses réglages. Couper une alerte
            n’arrête que la notification : une facture échue passe quand même « en retard ».
          </p>
        }
        confirmLabel="Couper l’alerte"
        pendingLabel="Enregistrement…"
        onConfirm={() => (turningOff ? change(turningOff, false) : Promise.resolve())}
      />
    </section>
  );
}
