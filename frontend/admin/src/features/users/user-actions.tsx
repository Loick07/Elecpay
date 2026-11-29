"use client";

// Actions sur un compte (maquette A3) : désactiver (motif obligatoire, ferme toutes ses sessions),
// réactiver, envoyer un code de réinitialisation par SMS. Le SERVEUR décide (403 / 409) ; l'écran
// masque ce qui serait refusé :
// - le support ne voit aucune action (`toggle_account` : admin et super admin) ;
// - personne n'agit sur son propre compte ; un compte de l'équipe : super admin seulement.
// Chaque action est inscrite au journal par le backend ; le détail est relu ensuite.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { ConfirmWithReason } from "@/components/confirm-with-reason";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toaster";
import { api, unwrap } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";
import { formatPhone } from "@/lib/format";
import { usePermissions } from "@/lib/permissions/permissions";
import { useTeamMember } from "@/lib/session/session-context";
import { REASON_LIMITS } from "@/lib/validation";

import { isTeamRole, usersKeys } from "./user-labels";

type UserDetail = components["schemas"]["AdminUserDetail"];

/** Motifs de la maquette A3 (« Autre motif » ouvre le champ libre). */
export const DEACTIVATION_REASONS = [
  "Demande du titulaire",
  "Suspicion de fraude",
  "Compte en double",
] as const;

/** Ce que l'écran propose, d'après les droits (le serveur revérifie). */
export function accountActions(
  user: Pick<UserDetail, "id" | "role">,
  me: { id: number },
  rights: { canToggle: boolean; superAdmin: boolean },
): { allowed: boolean; note: string | null } {
  if (!rights.canToggle) return { allowed: false, note: null };
  if (user.id === me.id) {
    return { allowed: false, note: "Votre propre compte : rendez-vous dans Mon compte." };
  }
  if (isTeamRole(user.role) && !rights.superAdmin) {
    return { allowed: false, note: "Seul un super admin agit sur un compte de l’équipe." };
  }
  return { allowed: true, note: null };
}

export function UserActions({ user }: { user: UserDetail }) {
  const permissions = usePermissions();
  const me = useTeamMember();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [dialog, setDialog] = useState<"deactivate" | "reactivate" | "reset" | null>(null);
  const { allowed, note } = accountActions(user, me, {
    canToggle: permissions.can("toggle_account"),
    superAdmin: permissions.hasLevel("super_admin"),
  });

  if (!allowed) {
    return note ? <p className="text-admin-label text-ink-muted max-w-xs">{note}</p> : null;
  }

  const refresh = () => queryClient.invalidateQueries({ queryKey: usersKeys.all });
  const path = { params: { path: { user_id: user.id } } };
  const close = (open: boolean) => !open && setDialog(null);

  return (
    <div className="flex flex-wrap gap-2">
      {user.is_active ? (
        <>
          <Button size="sm" onClick={() => setDialog("reset")}>
            Envoyer un code de réinitialisation
          </Button>
          <Button size="sm" variant="danger" onClick={() => setDialog("deactivate")}>
            Désactiver le compte
          </Button>
        </>
      ) : (
        <Button size="sm" variant="primary" onClick={() => setDialog("reactivate")}>
          Réactiver le compte
        </Button>
      )}

      <ConfirmWithReason
        open={dialog === "deactivate"}
        onOpenChange={close}
        title={`Désactiver le compte de ${user.full_name} ?`}
        description={
          <p>
            Il ne pourra plus se connecter ni payer, et toutes ses sessions seront fermées. Ses
            factures et son historique sont conservés. Vous pourrez le réactiver.
          </p>
        }
        presets={DEACTIVATION_REASONS}
        limits={REASON_LIMITS.short}
        confirmLabel="Désactiver"
        pendingLabel="Désactivation…"
        onConfirm={async (reason) => {
          const result = await unwrap(
            api.POST("/api/v1/admin/users/{user_id}/deactivate", { ...path, body: { reason } }),
          );
          const closed = result.sessions_closed ?? 0;
          toast(
            `Compte désactivé. ${closed} ${closed > 1 ? "sessions fermées" : "session fermée"}.`,
          );
          await refresh();
        }}
      />
      <ConfirmDialog
        open={dialog === "reactivate"}
        onOpenChange={close}
        title={`Réactiver le compte de ${user.full_name} ?`}
        description={<p>Il pourra de nouveau se connecter et payer ses factures.</p>}
        confirmLabel="Réactiver le compte"
        pendingLabel="Réactivation…"
        onConfirm={async () => {
          await unwrap(api.POST("/api/v1/admin/users/{user_id}/reactivate", { ...path, body: {} }));
          toast("Compte réactivé.");
          await refresh();
        }}
      />
      <ConfirmDialog
        open={dialog === "reset"}
        onOpenChange={close}
        title={`Envoyer un code de réinitialisation à ${user.full_name} ?`}
        description={
          <p>
            Un code part par SMS au numéro du compte, pour choisir un nouveau mot de passe. Il n’est
            jamais montré à l’équipe ; l’envoi est inscrit au journal.
          </p>
        }
        confirmLabel="Envoyer le code"
        pendingLabel="Envoi…"
        onConfirm={async () => {
          const sent = await unwrap(api.POST("/api/v1/admin/users/{user_id}/reset-code", path));
          toast(`Code envoyé par SMS au ${formatPhone(sent.phone)}.`);
          await refresh();
        }}
      />
    </div>
  );
}
