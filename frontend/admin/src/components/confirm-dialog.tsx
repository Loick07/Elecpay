"use client";

// Confirmation SANS motif (réactiver un compte, envoyer un code de réinitialisation…) : fenêtre
// `alertdialog` de Radix ; « Annuler » reçoit le focus (choix prudent de Radix), l'action part une
// seule fois, un refus de l'API reste affiché dans la fenêtre avec sa référence ; à la fermeture, le
// focus revient au bouton qui l'a ouverte (Radix sans `Trigger` le laissait tomber sur la page).
import { useMutation } from "@tanstack/react-query";
import { AlertDialog as Primitive } from "radix-ui";
import { type ReactNode, useEffect, useRef } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { describeError } from "@/lib/api/errors";

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  pendingLabel,
  variant = "primary",
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  pendingLabel: string;
  variant?: "primary" | "danger";
  onConfirm: () => Promise<unknown>;
}) {
  const action = useMutation({ mutationFn: onConfirm, onSuccess: () => onOpenChange(false) });
  const opener = useRef<HTMLElement | null>(null);
  const { reset } = action;

  useEffect(() => {
    if (open) reset();
  }, [open, reset]);

  const failure = action.error ? describeError(action.error) : null;
  return (
    <Primitive.Root open={open} onOpenChange={(next) => !action.isPending && onOpenChange(next)}>
      <Primitive.Portal>
        <Primitive.Overlay className="fixed inset-0 z-40 bg-[rgb(5_13_26/0.55)]" />
        <Primitive.Content
          onOpenAutoFocus={() => {
            const active = document.activeElement;
            opener.current = active instanceof HTMLElement ? active : null;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (opener.current?.isConnected) opener.current.focus();
          }}
          className="bg-surface-1 shadow-float fixed top-1/2 left-1/2 z-50 flex w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-lg p-6"
        >
          <Primitive.Title className="text-admin-h1 text-ink">{title}</Primitive.Title>
          <Primitive.Description asChild>
            <div className="text-admin-body text-ink-muted flex flex-col gap-2">{description}</div>
          </Primitive.Description>
          {failure ? (
            <Alert tone="error" reference={failure.reference}>
              {failure.message}
            </Alert>
          ) : null}
          <div className="flex flex-wrap justify-end gap-3">
            <Primitive.Cancel asChild>
              <Button size="sm" disabled={action.isPending}>
                Annuler
              </Button>
            </Primitive.Cancel>
            <Button
              size="sm"
              variant={variant}
              loading={action.isPending}
              loadingLabel={pendingLabel}
              onClick={() => action.mutate()}
            >
              {confirmLabel}
            </Button>
          </div>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}
