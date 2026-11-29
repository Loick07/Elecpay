"use client";

// « Relancer la vérification auprès de l'opérateur » (maquette A8) : la SEULE action sur un
// paiement. L'API demande l'état du débit à l'opérateur et l'applique par le même chemin que ses
// notifications : un succès n'est enregistré que si l'opérateur le confirme. Une réponse qui
// contredit ElecPay ne change rien et met la transaction « à rapprocher ». 503 : l'opérateur ne
// répond pas, rien n'est modifié. Il n'existe AUCUN bouton « Marquer comme payée ».
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { api, unwrap } from "@/lib/api/client";
import { ApiError, describeError } from "@/lib/api/errors";
import type { components } from "@/lib/api/schema";

import { billsKeys } from "../bills/bill-labels";
import { menuCountsKeys } from "../shell/sidebar";
import { recheckTone, transactionsKeys } from "./transaction-labels";

type Detail = components["schemas"]["AdminTransactionDetail"];

export function useRecheck(transaction: Pick<Detail, "id">) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/api/v1/admin/transactions/{transaction_id}/recheck", {
          params: { path: { transaction_id: transaction.id } },
        }),
      ),
    // Quoi qu'il arrive, la transaction, les factures et la pastille du menu sont relues.
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: transactionsKeys.all }),
        queryClient.invalidateQueries({ queryKey: billsKeys.all }),
        queryClient.invalidateQueries({ queryKey: menuCountsKeys.pending }),
      ]);
    },
  });
}

export function RecheckButton({
  transaction,
  pending,
  onRecheck,
}: {
  transaction: Pick<Detail, "operator_label">;
  pending: boolean;
  onRecheck: () => void;
}) {
  return (
    <Button
      size="sm"
      variant="primary"
      icon={<RefreshCw aria-hidden="true" className="size-4" />}
      loading={pending}
      loadingLabel={`Interrogation de ${transaction.operator_label}…`}
      onClick={onRecheck}
    >
      Relancer la vérification auprès de l’opérateur
    </Button>
  );
}

/** Avis après une relance : la phrase de l'API, ou l'erreur (opérateur injoignable…) et sa référence. */
export function RecheckOutcome({
  recheck,
  transaction,
}: {
  recheck: ReturnType<typeof useRecheck>;
  transaction: Pick<Detail, "bill_id" | "bill_reference" | "operator_label">;
}) {
  if (recheck.isError) {
    const { message, reference } = describeError(recheck.error);
    const unavailable = recheck.error instanceof ApiError && recheck.error.status === 503;
    return (
      <Alert tone="error" reference={reference}>
        {unavailable
          ? `${transaction.operator_label} ne répond pas : rien n’a été modifié. Réessayez plus tard.`
          : message}
      </Alert>
    );
  }
  if (!recheck.data) return null;
  const result = recheck.data;
  return (
    <Alert tone={recheckTone(result.outcome)}>
      {result.message}
      {result.status_after === "reussie" ? (
        <>
          {" "}
          <Link href={`/factures/${transaction.bill_id}`} className="font-semibold underline">
            Voir la facture N° {transaction.bill_reference}
          </Link>
          .
        </>
      ) : null}
    </Alert>
  );
}
