"use client";

// « Télécharger le PDF » (maquette A6, DA4.1) : le MÊME document que celui du foyer, pour toute
// l'équipe (support compris). Il contient des données personnelles du client : chaque
// téléchargement est inscrit au journal par l'API (qui, quelle facture, quand), et le bouton le dit.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileDown } from "lucide-react";
import { useId } from "react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toaster";
import { fetchBillPdf, saveFile } from "@/lib/api/download";
import { describeError } from "@/lib/api/errors";
import { usePermissions } from "@/lib/permissions/permissions";

import { billsKeys } from "./bill-labels";

export function BillPdfButton({ billId, reference }: { billId: number; reference: string }) {
  const permissions = usePermissions();
  const queryClient = useQueryClient();
  const toast = useToast();
  const noteId = useId();
  const download = useMutation({
    mutationFn: () => fetchBillPdf(billId),
    onSuccess: async ({ blob, filename }) => {
      const name = filename ?? `facture-${reference}.pdf`;
      saveFile(blob, name);
      toast(`PDF téléchargé : ${name}. Téléchargement inscrit au journal.`);
      // L'historique de la facture montre maintenant ce téléchargement.
      await queryClient.invalidateQueries({ queryKey: billsKeys.detail(billId) });
    },
    onError: (error) => {
      const { message, reference: ref } = describeError(error);
      toast(`PDF indisponible. ${message}${ref ? ` (référence : ${ref})` : ""}`, "error");
    },
  });
  if (!permissions.hasLevel("staff")) return null;
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        size="sm"
        aria-describedby={noteId}
        icon={<FileDown aria-hidden="true" className="size-4" />}
        loading={download.isPending}
        loadingLabel="Préparation du PDF…"
        onClick={() => download.mutate()}
      >
        Télécharger le PDF
      </Button>
      <span id={noteId} className="text-admin-label text-ink-muted">
        Données personnelles : inscrit au journal.
      </span>
    </div>
  );
}
