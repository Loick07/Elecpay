"use client";

// Onglet « Intégrations » (maquette A11), admin : MTN MoMo, Airtel Money, E²C, notifications push…
// (simulateur, branché ou phase 2), environnement, mode démo. AUCUN SECRET : l'API ne dit que s'il est
// configuré ou non (secret des notifications de paiement, adresse HTTPS des reçus).
import { useQuery } from "@tanstack/react-query";

import { ErrorState } from "@/components/ui/state-block";
import { api, unwrap } from "@/lib/api/client";
import { describeError } from "@/lib/api/errors";
import { cn } from "@/lib/utils";

import { INTEGRATION_MODES, settingsKeys } from "./settings-labels";

export function IntegrationsTab() {
  const status = useQuery({
    queryKey: settingsKeys.integrations,
    queryFn: () => unwrap(api.GET("/api/v1/admin/integrations")),
  });
  if (status.isPending) {
    return (
      <p role="status" className="text-ink-muted">
        Chargement des intégrations…
      </p>
    );
  }
  if (status.isError) {
    const { message, reference } = describeError(status.error);
    return (
      <ErrorState
        message={message}
        reference={reference}
        onRetry={() => void status.refetch()}
        retrying={status.isFetching}
      />
    );
  }
  const data = status.data;
  return (
    <div className="flex flex-col gap-3">
      <ul aria-label="Intégrations" className="flex flex-wrap gap-3">
        {data.integrations.map((integration) => (
          <li
            key={integration.key}
            className="bg-surface-1 border-line flex min-w-0 flex-[1_1_280px] flex-col gap-2 rounded-md border p-[18px]"
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-ink text-[15px] leading-[22px] font-semibold">
                {integration.label}
              </span>
              <span
                className={cn(
                  "inline-flex h-[22px] items-center rounded-[6px] px-2 text-[11px] leading-[14px] font-semibold",
                  integration.mode === "simulated"
                    ? "bg-current-soft text-current-text"
                    : integration.mode === "live"
                      ? "bg-success-soft text-success-text"
                      : "bg-surface-2 text-ink-muted",
                )}
              >
                {INTEGRATION_MODES[integration.mode]}
              </span>
            </span>
            <span className="text-ink-muted text-[13px] leading-5">{integration.detail}</span>
          </li>
        ))}
      </ul>
      <dl className="bg-surface-1 border-line grid gap-x-6 gap-y-1.5 rounded-md border p-[18px] text-[13px] leading-5 sm:grid-cols-[auto_1fr]">
        <dt className="text-ink-muted">Environnement</dt>
        <dd className="text-ink font-mono text-xs leading-5">{data.environment}</dd>
        <dt className="text-ink-muted">Secret des notifications de paiement</dt>
        <dd className={data.webhook_secret_configured ? "text-success-text" : "text-warning-text"}>
          {data.webhook_secret_configured ? "configuré (jamais affiché)" : "non configuré"}
        </dd>
        <dt className="text-ink-muted">Adresse de vérification des reçus</dt>
        <dd
          className={data.receipt_verify_url_is_https ? "text-success-text" : "text-warning-text"}
        >
          {data.receipt_verify_url_is_https ? "en HTTPS" : "pas en HTTPS (développement)"}
        </dd>
      </dl>
      {data.demo_mode ? (
        // Teinte douce sur une base BLANCHE opaque : sur le fond de page, le contraste baissait
        // (vu par axe le 29/11/2026, comme les badges en A2).
        <div className="bg-surface-1 rounded-md">
          <p className="border-current-text bg-current-soft text-ink rounded-md border border-dashed p-4 text-[13px] leading-5">
            <strong className="text-current-text font-semibold">Mode démo actif.</strong> Les
            clients voient le badge « Mode démo » et chaque reçu porte la mention. Il ne se
            désactive qu’une fois les vraies intégrations branchées et testées.
          </p>
        </div>
      ) : null}
    </div>
  );
}
