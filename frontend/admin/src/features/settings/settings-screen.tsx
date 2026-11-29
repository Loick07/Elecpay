"use client";

// Écran A11 « Paramètres et rôles » (maquette `Parametres.dc.html`) : quatre onglets, montrés selon
// les droits lus dans l'API — Équipe et Intégrations (admin), Permissions et Tarifs (toute l'équipe).
// L'onglet affiché est dans l'adresse (`?onglet=tarifs`). Les rôles, les invitations et les tarifs ne
// se modifient que par un super admin (le serveur décide de toute façon).
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type KeyboardEvent, useRef } from "react";

import { usePermissions } from "@/lib/permissions/permissions";
import { ROLE_LABELS } from "@/lib/session/session-context";
import { cn } from "@/lib/utils";

import { TeamPage } from "../shell/team-page";
import { IntegrationsTab } from "./integrations-tab";
import { PermissionsTab } from "./permissions-tab";
import { type TabKey, TABS } from "./settings-labels";
import { TariffsTab } from "./tariffs-tab";
import { TeamTab } from "./team-tab";

export function SettingsScreen() {
  const permissions = usePermissions();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const visible = TABS.filter((tab) => permissions.hasLevel(tab.level));
  const wanted = params.get("onglet");
  const active = visible.find((tab) => tab.key === wanted) ?? visible[0];
  const role = permissions.query.data?.role;

  function select(key: TabKey) {
    router.replace(`${pathname}?onglet=${key}`, { scroll: false });
  }

  // Flèches gauche / droite entre les onglets (motif « tablist » de l'ARIA).
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = (index + (event.key === "ArrowRight" ? 1 : visible.length - 1)) % visible.length;
    const tab = visible[next];
    if (!tab) return;
    select(tab.key);
    buttons.current[next]?.focus();
  }

  return (
    <TeamPage
      title="Paramètres et rôles"
      description={
        role === "super_admin"
          ? "Vous êtes super admin : vous pouvez inviter un membre, changer un rôle et programmer un tarif."
          : role
            ? `Votre rôle : ${ROLE_LABELS[role] ?? role}. Les rôles, les invitations et les tarifs ne se modifient que par un super admin.`
            : undefined
      }
    >
      {active ? (
        <>
          <div
            role="tablist"
            aria-label="Sections"
            className="bg-surface-2 flex flex-wrap gap-1 self-start rounded-[12px] p-1"
          >
            {visible.map((tab, index) => {
              const on = tab.key === active.key;
              return (
                <button
                  key={tab.key}
                  ref={(element) => {
                    buttons.current[index] = element;
                  }}
                  type="button"
                  role="tab"
                  id={`onglet-${tab.key}`}
                  aria-selected={on}
                  aria-controls={`panneau-${tab.key}`}
                  tabIndex={on ? 0 : -1}
                  onClick={() => select(tab.key)}
                  onKeyDown={(event) => onKeyDown(event, index)}
                  className={cn(
                    "min-h-9 rounded-[9px] px-3.5 text-[13px] leading-5",
                    on
                      ? "bg-surface-1 text-ink shadow-card font-semibold"
                      : "text-ink-muted font-medium",
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <div
            role="tabpanel"
            id={`panneau-${active.key}`}
            aria-labelledby={`onglet-${active.key}`}
          >
            {active.key === "equipe" ? <TeamTab /> : null}
            {active.key === "permissions" ? <PermissionsTab /> : null}
            {active.key === "tarifs" ? <TariffsTab /> : null}
            {active.key === "integrations" ? <IntegrationsTab /> : null}
          </div>
        </>
      ) : (
        <p role="status" className="text-ink-muted">
          Vérification de vos droits…
        </p>
      )}
    </TeamPage>
  );
}
