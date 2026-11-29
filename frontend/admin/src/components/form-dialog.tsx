"use client";

// Fenêtre de FORMULAIRE d'une action sensible (plusieurs champs : litige, invitation d'un membre,
// changement de rôle, nouveau tarif…) : `alertdialog` de Radix, titre et conséquences lus, jamais
// fermée par un clic à côté ni pendant l'envoi ; à l'ouverture, le focus va sur le premier champ ;
// à la fermeture, il revient à ce qui l'avait ouverte. Pour un simple motif : `ConfirmWithReason`.
import { AlertDialog as Primitive } from "radix-ui";
import { type ReactNode, useRef } from "react";

import { Button } from "@/components/ui/button";

export function FormDialog({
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

export function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="text-admin-label text-error-text">
      {message}
    </p>
  ) : null;
}

export function FormDialogButtons({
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
