"use client";

// Actions sur une facture (maquette A6, décisions DA4.3) — le SERVEUR décide (403 / 409) :
// - « Annuler la facture » : motif d'au moins 10 caractères, jamais de suppression ni de montant
//   modifié ; montré seulement si l'API le permet (`can_cancel` : ni payée, ni déjà annulée, ni
//   paiement en cours) et au niveau admin (`cancel_bill`) ;
// - « Réémettre » une facture annulée (`can_reissue`) : nouvelle facture recalculée, nouveau numéro,
//   émise aujourd'hui ; le titulaire et les payeurs délégués sont prévenus. On ouvre la nouvelle.
// Le support ne voit aucune action. Chaque action est inscrite au journal par le backend.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ConfirmWithReason } from "@/components/confirm-with-reason";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toaster";
import { api, unwrap } from "@/lib/api/client";
import type { components } from "@/lib/api/schema";
import { usePermissions } from "@/lib/permissions/permissions";
import { REASON_LIMITS } from "@/lib/validation";

import { billsKeys } from "./bill-labels";

type BillDetail = components["schemas"]["AdminBillDetail"];

/** Pourquoi l'annulation n'est pas proposée (dit aux admins seulement). */
export function cancelBlockedReason(
  bill: Pick<BillDetail, "status" | "can_cancel">,
): string | null {
  if (bill.can_cancel) return null;
  if (bill.status === "paid") return "Facture payée : elle ne peut plus être annulée.";
  if (bill.status === "pending_payment") {
    return "Paiement en cours : l’annulation attend la réponse de l’opérateur.";
  }
  return null;
}

export function BillActions({ bill }: { bill: BillDetail }) {
  const permissions = usePermissions();
  const queryClient = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const [dialog, setDialog] = useState<"cancel" | "reissue" | null>(null);

  if (!permissions.can("cancel_bill")) return null;
  const blocked = cancelBlockedReason(bill);
  const path = { params: { path: { bill_id: bill.id } } };
  const close = (open: boolean) => !open && setDialog(null);

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap justify-end gap-2">
        {bill.can_cancel ? (
          <Button size="sm" variant="danger" onClick={() => setDialog("cancel")}>
            Annuler la facture
          </Button>
        ) : null}
        {bill.can_reissue ? (
          <Button size="sm" variant="primary" onClick={() => setDialog("reissue")}>
            Réémettre la facture
          </Button>
        ) : null}
      </div>
      {blocked ? (
        <p className="text-admin-label text-ink-muted max-w-xs text-right">{blocked}</p>
      ) : null}

      <ConfirmWithReason
        open={dialog === "cancel"}
        onOpenChange={close}
        title={`Annuler la facture N° ${bill.reference} ?`}
        description={
          <p>
            La facture ne sera pas supprimée : elle passera au statut « Annulée », le client ne
            pourra plus la payer et il sera prévenu. Vous pourrez ensuite réémettre la période.
          </p>
        }
        reasonLabel="Motif de l’annulation (obligatoire)"
        limits={REASON_LIMITS.long}
        confirmLabel="Annuler la facture"
        pendingLabel="Annulation…"
        onConfirm={async (reason) => {
          await unwrap(
            api.POST("/api/v1/admin/bills/{bill_id}/cancel", { ...path, body: { reason } }),
          );
          toast("Facture annulée.");
          await queryClient.invalidateQueries({ queryKey: billsKeys.all });
        }}
      />
      <ConfirmWithReason
        open={dialog === "reissue"}
        onOpenChange={close}
        title={`Réémettre la période de la facture N° ${bill.reference} ?`}
        description={
          <p>
            Une nouvelle facture est calculée à partir des relevés actuels et du tarif du début de
            période : nouveau numéro, émise aujourd’hui, 15 jours pour payer. Le titulaire et les
            payeurs délégués reçoivent « Facture corrigée ».
          </p>
        }
        reasonLabel="Motif de la réémission (obligatoire)"
        limits={REASON_LIMITS.long}
        confirmLabel="Réémettre"
        pendingLabel="Réémission…"
        onConfirm={async (reason) => {
          const result = await unwrap(
            api.POST("/api/v1/admin/bills/{bill_id}/reissue", { ...path, body: { reason } }),
          );
          toast(
            `Facture réémise : N° ${result.bill.reference}. ${result.notifications} ${
              result.notifications > 1 ? "personnes prévenues" : "personne prévenue"
            }.`,
          );
          await queryClient.invalidateQueries({ queryKey: billsKeys.all });
          router.push(`/factures/${result.bill.id}`);
        }}
      />
    </div>
  );
}
