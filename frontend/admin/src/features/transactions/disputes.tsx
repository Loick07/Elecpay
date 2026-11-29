"use client";

// Litiges d'une transaction (maquette A8 « Ouvrir un litige » ; décision DA5.1 « Clore le litige ») :
// un DOSSIER DE SUIVI, quand le client affirme avoir été débité. Il ne change JAMAIS ni la
// transaction ni la facture (le backend le garantit) ; un seul litige ouvert par transaction.
// - ouvrir (admin) : motif d'au moins 10 caractères, référence du SMS de débit facultative ;
// - clore (admin) : la conclusion de l'opérateur (aucun débit, remboursé, débit confirmé) et une
//   note d'au moins 10 caractères ; enregistrée, jamais appliquée au paiement.
// Le support voit les litiges, sans bouton. Chaque action est inscrite au journal par le backend.
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertDialog as Primitive } from "radix-ui";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { inputClasses } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toaster";
import { api, unwrap } from "@/lib/api/client";
import { ApiError, describeError, fieldErrors } from "@/lib/api/errors";
import type { components } from "@/lib/api/schema";
import { formatDateTime } from "@/lib/format";
import { usePermissions } from "@/lib/permissions/permissions";
import { cn } from "@/lib/utils";
import { normalizeFullName, REASON_LIMITS, reasonField } from "@/lib/validation";

import { RESOLUTION_LABELS, transactionsKeys } from "./transaction-labels";

type Detail = components["schemas"]["AdminTransactionDetail"];
type Dispute = components["schemas"]["DisputePublic"];
type Resolution = components["schemas"]["DisputeResolution"];

const RESOLUTIONS = Object.keys(RESOLUTION_LABELS) as Resolution[];

/** Référence du SMS de débit : facultative ; sinon 3 à 64 caractères (backend : `clean_text`). */
export const customerReferenceField = z
  .string()
  .transform(normalizeFullName)
  .refine(
    (value) => value === "" || [...value].length >= 3,
    "Référence trop courte : 3 caractères minimum.",
  )
  .refine((value) => [...value].length <= 64, "Référence trop longue : 64 caractères maximum.");

export function DisputesCard({ transaction }: { transaction: Detail }) {
  const permissions = usePermissions();
  const [dialog, setDialog] = useState<"open" | Dispute | null>(null);
  const isAdmin = permissions.hasLevel("admin");
  const close = (open: boolean) => !open && setDialog(null);

  return (
    <section
      aria-label="Litiges"
      className="bg-surface-1 border-line flex min-w-0 flex-col gap-3 rounded-md border p-[18px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-ink text-[15px] leading-[22px] font-semibold">Litiges</h2>
        {isAdmin && transaction.can_open_dispute ? (
          <Button size="sm" onClick={() => setDialog("open")}>
            Ouvrir un litige
          </Button>
        ) : null}
      </div>
      {transaction.disputes.length === 0 ? (
        <p className="text-ink-muted text-[13px] leading-5">Aucun litige sur cette transaction.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {transaction.disputes.map((dispute) => (
            <DisputeItem
              key={dispute.id}
              dispute={dispute}
              onClose={isAdmin && dispute.status === "open" ? () => setDialog(dispute) : undefined}
            />
          ))}
        </ul>
      )}

      <OpenDisputeDialog open={dialog === "open"} onOpenChange={close} transaction={transaction} />
      <CloseDisputeDialog
        dispute={typeof dialog === "object" && dialog !== null ? dialog : null}
        onOpenChange={close}
        transaction={transaction}
      />
    </section>
  );
}

function DisputeItem({ dispute, onClose }: { dispute: Dispute; onClose?: () => void }) {
  const now = new Date();
  const open = dispute.status === "open";
  return (
    <li className="border-line flex flex-col gap-1.5 rounded-[10px] border p-3 text-[13px] leading-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={cn(
            "inline-flex h-[22px] items-center rounded-[6px] px-2 text-[11px] leading-[14px] font-semibold",
            open ? "bg-warning-soft text-warning-text" : "bg-surface-2 text-ink-muted",
          )}
        >
          {open ? "Litige ouvert" : "Litige clos"}
        </span>
        {onClose ? (
          <Button size="sm" onClick={onClose}>
            Clore le litige
          </Button>
        ) : null}
      </div>
      <p className="text-ink">{dispute.reason}</p>
      <p className="text-ink-muted">
        Ouvert le {formatDateTime(dispute.opened_at, now)} par {dispute.opened_by}
        {dispute.customer_reference ? (
          <>
            {" "}
            · référence du SMS : <span className="font-mono">{dispute.customer_reference}</span>
          </>
        ) : null}
      </p>
      {!open && dispute.resolution ? (
        <p className="text-ink-muted">
          Clos
          {dispute.resolved_at ? ` le ${formatDateTime(dispute.resolved_at, now)}` : ""}
          {dispute.resolved_by ? ` par ${dispute.resolved_by}` : ""} :{" "}
          <span className="text-ink font-medium">{RESOLUTION_LABELS[dispute.resolution]}</span>
          {dispute.resolution_note ? ` · ${dispute.resolution_note}` : ""}
        </p>
      ) : null}
    </li>
  );
}

/** Cadre commun des deux fenêtres : `alertdialog`, focus dedans puis rendu à ce qui l'a ouverte. */
function DialogFrame({
  open,
  onOpenChange,
  busy,
  title,
  description,
  firstFieldId,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  title: string;
  description: ReactNode;
  firstFieldId: string;
  children: ReactNode;
}) {
  const opener = useRef<HTMLElement | null>(null);
  return (
    <Primitive.Root open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <Primitive.Portal>
        <Primitive.Overlay className="fixed inset-0 z-40 bg-[rgb(5_13_26/0.55)]" />
        <Primitive.Content
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            const active = document.activeElement;
            opener.current = active instanceof HTMLElement ? active : null;
            document.getElementById(firstFieldId)?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (opener.current?.isConnected) opener.current.focus();
          }}
          className="bg-surface-1 shadow-float fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100vh-2rem)] w-[min(34rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-lg p-6"
        >
          <Primitive.Title className="text-admin-h1 text-ink">{title}</Primitive.Title>
          <Primitive.Description asChild>
            <div className="text-admin-body text-ink-muted flex flex-col gap-2">{description}</div>
          </Primitive.Description>
          {children}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="text-admin-label text-error-text">
      {message}
    </p>
  ) : null;
}

function DialogButtons({
  busy,
  confirm,
  pending,
}: {
  busy: boolean;
  confirm: string;
  pending: string;
}) {
  return (
    <div className="flex flex-wrap justify-end gap-3">
      <Primitive.Cancel asChild>
        <Button size="sm" disabled={busy}>
          Annuler
        </Button>
      </Primitive.Cancel>
      <Button type="submit" size="sm" variant="primary" loading={busy} loadingLabel={pending}>
        {confirm}
      </Button>
    </div>
  );
}

/** Après une action : la transaction et les listes sont relues (litige affiché, pastilles). */
function useDisputeDone() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: transactionsKeys.all });
}

function OpenDisputeDialog({
  open,
  onOpenChange,
  transaction,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  transaction: Detail;
}) {
  const schema = z.object({
    reason: reasonField(REASON_LIMITS.long.min, REASON_LIMITS.long.max),
    customer_reference: customerReferenceField,
  });
  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { reason: "", customer_reference: "" },
  });
  const toast = useToast();
  const refresh = useDisputeDone();
  const action = useMutation({
    mutationFn: (values: z.output<typeof schema>) =>
      unwrap(
        api.POST("/api/v1/admin/transactions/{transaction_id}/disputes", {
          params: { path: { transaction_id: transaction.id } },
          body: {
            reason: values.reason,
            customer_reference: values.customer_reference || null,
          },
        }),
      ),
    onSuccess: async () => {
      onOpenChange(false);
      toast("Litige ouvert. La transaction et la facture ne changent pas.");
      await refresh();
    },
    onError: (error) => {
      if (!(error instanceof ApiError)) return;
      const fields = fieldErrors(error);
      if (fields.reason) form.setError("reason", { message: fields.reason });
      if (fields.customer_reference) {
        form.setError("customer_reference", { message: fields.customer_reference });
      }
    },
  });
  const { reset: resetForm } = form;
  const { reset: resetAction } = action;
  useEffect(() => {
    if (open) {
      resetForm({ reason: "", customer_reference: "" });
      resetAction();
    }
  }, [open, resetForm, resetAction]);

  const id = useId();
  const errors = form.formState.errors;
  const failure =
    action.error && !errors.reason && !errors.customer_reference
      ? describeError(action.error)
      : null;
  return (
    <DialogFrame
      open={open}
      onOpenChange={onOpenChange}
      busy={action.isPending}
      title={`Ouvrir un litige sur ${transaction.reference} ?`}
      firstFieldId={`${id}-motif`}
      description={
        <p>
          Le client affirme avoir été débité. Le litige est un dossier de suivi, traité avec{" "}
          {transaction.operator_label} : il ne change ni la transaction ni la facture.
        </p>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => void form.handleSubmit((values) => action.mutate(values))(event)}
      >
        {failure ? (
          <Alert tone="error" reference={failure.reference}>
            {failure.message}
          </Alert>
        ) : null}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-motif`} className="text-admin-label text-ink-muted">
            Motif (obligatoire)
          </label>
          <textarea
            id={`${id}-motif`}
            rows={3}
            aria-invalid={errors.reason ? true : undefined}
            aria-describedby={
              errors.reason ? `${id}-motif-erreur ${id}-motif-aide` : `${id}-motif-aide`
            }
            className={cn(inputClasses, "min-h-24 resize-y py-3")}
            {...form.register("reason")}
          />
          <p id={`${id}-motif-aide`} className="text-admin-label text-ink-muted">
            Au moins {REASON_LIMITS.long.min} caractères. Inscrit au journal d’activité avec votre
            nom.
          </p>
          <FieldError id={`${id}-motif-erreur`} message={errors.reason?.message} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-sms`} className="text-admin-label text-ink-muted">
            Référence du SMS de débit (facultative)
          </label>
          <input
            id={`${id}-sms`}
            type="text"
            autoComplete="off"
            aria-invalid={errors.customer_reference ? true : undefined}
            aria-describedby={errors.customer_reference ? `${id}-sms-erreur` : undefined}
            className={inputClasses}
            {...form.register("customer_reference")}
          />
          <FieldError id={`${id}-sms-erreur`} message={errors.customer_reference?.message} />
        </div>
        <DialogButtons busy={action.isPending} confirm="Ouvrir le litige" pending="Ouverture…" />
      </form>
    </DialogFrame>
  );
}

function CloseDisputeDialog({
  dispute,
  onOpenChange,
  transaction,
}: {
  dispute: Dispute | null;
  onOpenChange: (open: boolean) => void;
  transaction: Detail;
}) {
  const schema = z.object({
    resolution: z.enum(RESOLUTIONS, { message: "Choisissez la conclusion de l’opérateur." }),
    note: reasonField(REASON_LIMITS.long.min, REASON_LIMITS.long.max),
  });
  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { resolution: undefined, note: "" },
  });
  const toast = useToast();
  const refresh = useDisputeDone();
  const action = useMutation({
    mutationFn: (values: z.output<typeof schema>) =>
      unwrap(
        api.POST("/api/v1/admin/transactions/{transaction_id}/disputes/{dispute_id}/close", {
          params: { path: { transaction_id: transaction.id, dispute_id: dispute?.id ?? 0 } },
          body: values,
        }),
      ),
    onSuccess: async () => {
      onOpenChange(false);
      toast("Litige clos. La conclusion est enregistrée, sans rien changer au paiement.");
      await refresh();
    },
    onError: (error) => {
      if (!(error instanceof ApiError)) return;
      const fields = fieldErrors(error);
      if (fields.note) form.setError("note", { message: fields.note });
    },
  });
  const open = dispute !== null;
  const { reset: resetForm } = form;
  const { reset: resetAction } = action;
  useEffect(() => {
    if (open) {
      resetForm({ resolution: undefined, note: "" });
      resetAction();
    }
  }, [open, resetForm, resetAction]);

  const id = useId();
  const errors = form.formState.errors;
  const failure =
    action.error && !errors.note && !errors.resolution ? describeError(action.error) : null;
  return (
    <DialogFrame
      open={open}
      onOpenChange={onOpenChange}
      busy={action.isPending}
      title={`Clore le litige sur ${transaction.reference} ?`}
      firstFieldId={`${id}-conclusion-0`}
      description={
        <p>
          Indiquez ce que {transaction.operator_label} a confirmé. La conclusion est enregistrée,
          jamais appliquée au paiement : un débit confirmé se régularise hors ElecPay. Un litige
          clos ne change plus.
        </p>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => void form.handleSubmit((values) => action.mutate(values))(event)}
      >
        {failure ? (
          <Alert tone="error" reference={failure.reference}>
            {failure.message}
          </Alert>
        ) : null}
        <fieldset
          aria-describedby={errors.resolution ? `${id}-conclusion-erreur` : undefined}
          className="flex flex-col gap-2"
        >
          <legend className="text-admin-label text-ink-muted mb-1.5">
            Conclusion de l’opérateur (obligatoire)
          </legend>
          {RESOLUTIONS.map((resolution, index) => (
            <label
              key={resolution}
              className="text-admin-body text-ink border-line has-[:checked]:border-volt has-[:checked]:bg-volt-soft flex min-h-10 cursor-pointer items-center gap-2.5 rounded-[10px] border px-3"
            >
              <input
                id={`${id}-conclusion-${index}`}
                type="radio"
                value={resolution}
                className="accent-volt size-4"
                {...form.register("resolution")}
              />
              {RESOLUTION_LABELS[resolution]}
            </label>
          ))}
          <FieldError id={`${id}-conclusion-erreur`} message={errors.resolution?.message} />
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-note`} className="text-admin-label text-ink-muted">
            Note (obligatoire)
          </label>
          <textarea
            id={`${id}-note`}
            rows={3}
            aria-invalid={errors.note ? true : undefined}
            aria-describedby={errors.note ? `${id}-note-erreur ${id}-note-aide` : `${id}-note-aide`}
            className={cn(inputClasses, "min-h-24 resize-y py-3")}
            {...form.register("note")}
          />
          <p id={`${id}-note-aide`} className="text-admin-label text-ink-muted">
            Au moins {REASON_LIMITS.long.min} caractères (ex. « MTN confirme : aucun débit le 12/11
            »). Inscrite au journal d’activité avec votre nom.
          </p>
          <FieldError id={`${id}-note-erreur`} message={errors.note?.message} />
        </div>
        <DialogButtons busy={action.isPending} confirm="Clore le litige" pending="Clôture…" />
      </form>
    </DialogFrame>
  );
}
