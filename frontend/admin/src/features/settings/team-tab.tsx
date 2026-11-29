"use client";

// Onglet « Équipe » (maquette A11), admin : membres, rôle, double authentification, dernière
// connexion ou « Invitation en attente ». SUPER ADMIN seulement (le serveur décide aussi) :
// - « Inviter un membre » : nom, téléphone, e-mail facultatif, rôle ; le code pour choisir le mot de
//   passe part par SMS et n'est JAMAIS montré à l'équipe ;
// - « Changer le rôle » : nouveau rôle et motif ; jamais son propre rôle ; il reste toujours un
//   super admin actif (refus du serveur affiché) ;
// - « Réinitialiser la double authentification » (DA8.2) : motif obligatoire ; ferme ses sessions ;
//   jamais sur soi-même.
// Chaque action est inscrite au journal par le backend.
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { type UseFormRegisterReturn, useForm } from "react-hook-form";
import { z } from "zod";

import { type AdminColumn, AdminTable } from "@/components/admin-table";
import { ConfirmWithReason } from "@/components/confirm-with-reason";
import { FieldError, FormDialog, FormDialogButtons } from "@/components/form-dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { inputClasses } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toaster";
import { api, unwrap } from "@/lib/api/client";
import { ApiError, describeError, fieldErrors } from "@/lib/api/errors";
import type { components } from "@/lib/api/schema";
import { formatDateTime, formatPhone } from "@/lib/format";
import { usePermissions } from "@/lib/permissions/permissions";
import { ROLE_LABELS, useTeamMember } from "@/lib/session/session-context";
import { cn } from "@/lib/utils";
import { fullNameField, phoneField, REASON_LIMITS, reasonField } from "@/lib/validation";

import { settingsKeys, TEAM_ROLES, twoFactorText } from "./settings-labels";

type Member = components["schemas"]["TeamMember"];
type TeamRole = components["schemas"]["TeamRole"];

const TONES = {
  success: "text-success-text",
  warning: "text-warning-text",
  muted: "text-ink-muted",
} as const;

export function TeamTab() {
  const permissions = usePermissions();
  const me = useTeamMember();
  const queryClient = useQueryClient();
  const toast = useToast();
  const isSuper = permissions.can("manage_team");
  const [inviting, setInviting] = useState(false);
  const [roleOf, setRoleOf] = useState<Member | null>(null);
  const [resetOf, setResetOf] = useState<Member | null>(null);

  const team = useQuery({
    queryKey: settingsKeys.team,
    queryFn: () => unwrap(api.GET("/api/v1/admin/team")),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: settingsKeys.team });
  const now = new Date();

  const columns: AdminColumn<Member>[] = [
    {
      id: "member",
      header: "Membre",
      cell: (member) => (
        <span className="flex flex-col">
          <span className="text-ink font-medium">
            {member.full_name}
            {member.id === me.id ? (
              <span className="text-ink-muted font-normal"> (vous)</span>
            ) : null}
          </span>
          <span className="text-ink-muted text-xs leading-4">{formatPhone(member.phone)}</span>
        </span>
      ),
    },
    {
      id: "role",
      header: "Rôle",
      cell: (member) => (
        <span className="flex flex-col items-start gap-0.5">
          <span className="bg-surface-2 text-ink inline-flex h-[22px] items-center rounded-[6px] px-2 text-[11px] leading-[14px] font-semibold">
            {ROLE_LABELS[member.role] ?? member.role}
          </span>
          {!member.is_active ? (
            <span className="text-error-text text-xs leading-4">compte désactivé</span>
          ) : null}
        </span>
      ),
    },
    {
      id: "two_factor",
      header: "Double authentification",
      cell: (member) => {
        const state = twoFactorText(member);
        return <span className={cn("font-medium", TONES[state.tone])}>{state.text}</span>;
      },
    },
    {
      id: "login",
      header: "Dernière connexion",
      cell: (member) =>
        member.invitation_pending ? (
          <span className="text-current-text font-medium">Invitation en attente</span>
        ) : member.last_login_at ? (
          <span className="text-ink-muted">{formatDateTime(member.last_login_at, now)}</span>
        ) : (
          <span className="text-ink-muted">Jamais</span>
        ),
    },
    ...(isSuper
      ? [
          {
            id: "actions",
            header: "Actions",
            cell: (member: Member) =>
              member.id === me.id ? (
                <span className="text-ink-muted text-xs">Votre compte</span>
              ) : (
                <span className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => setRoleOf(member)}>
                    Changer le rôle
                  </Button>
                  {member.two_factor !== "disabled" ? (
                    <Button size="sm" variant="danger" onClick={() => setResetOf(member)}>
                      Réinitialiser la double authentification
                    </Button>
                  ) : null}
                </span>
              ),
          } satisfies AdminColumn<Member>,
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-ink text-[15px] leading-[22px] font-semibold">
          Équipe ElecPay{team.data ? ` · ${team.data.length} membres` : ""}
        </h2>
        {isSuper ? (
          <Button size="sm" variant="primary" onClick={() => setInviting(true)}>
            Inviter un membre
          </Button>
        ) : (
          <p className="text-admin-label text-ink-muted">
            Inviter un membre et changer un rôle : super admin seulement.
          </p>
        )}
      </div>
      <AdminTable<Member>
        label="Équipe"
        columns={columns}
        rows={team.data}
        rowKey={(member) => String(member.id)}
        loading={team.isPending}
        refetching={team.isFetching && !team.isPending}
        error={team.error}
        onRetry={() => void team.refetch()}
        empty={{ title: "Aucun membre." }}
      />
      <p className="text-ink-muted text-xs leading-4">
        Un membre invité reçoit un code par SMS et choisit son mot de passe avec « Mot de passe
        oublié ou première connexion ». La double authentification est obligatoire pour les admins
        et les super admins.
      </p>

      <InviteDialog
        open={inviting}
        onOpenChange={setInviting}
        onDone={async (sentTo, name) => {
          toast(
            `Invitation envoyée : code par SMS au ${formatPhone(sentTo)}. ${name} choisira son mot de passe avec « Mot de passe oublié ou première connexion ».`,
          );
          await refresh();
        }}
      />
      <RoleDialog
        member={roleOf}
        onOpenChange={(open) => !open && setRoleOf(null)}
        onDone={async (member) => {
          toast(`Rôle de ${member.full_name} : ${ROLE_LABELS[member.role] ?? member.role}.`);
          await refresh();
        }}
      />
      <ConfirmWithReason
        open={resetOf !== null}
        onOpenChange={(open) => !open && setResetOf(null)}
        title={`Réinitialiser la double authentification de ${resetOf?.full_name ?? ""} ?`}
        description={
          <>
            <p>
              Sa double authentification et ses codes de secours sont effacés, et toutes ses
              sessions sont fermées. Il la réactivera à sa prochaine connexion.
            </p>
            <p>À faire seulement après avoir vérifié son identité (téléphone perdu…).</p>
          </>
        }
        reasonLabel="Motif (obligatoire)"
        limits={REASON_LIMITS.short}
        confirmLabel="Réinitialiser"
        pendingLabel="Réinitialisation…"
        onConfirm={async (reason) => {
          if (!resetOf) return;
          await unwrap(
            api.POST("/api/v1/admin/team/{member_id}/2fa/reset", {
              params: { path: { member_id: resetOf.id } },
              body: { reason },
            }),
          );
          toast(
            `Double authentification de ${resetOf.full_name} réinitialisée ; ses sessions sont fermées.`,
          );
          await refresh();
        }}
      />
    </div>
  );
}

const inviteSchema = z.object({
  full_name: fullNameField,
  phone: phoneField,
  email: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || z.email().safeParse(value).success,
      "Adresse e-mail invalide.",
    ),
  role: z.enum(["support", "admin", "super_admin"], { message: "Choisissez un rôle." }),
});

function InviteDialog({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: (sentTo: string, name: string) => Promise<unknown>;
}) {
  const id = useId();
  const form = useForm<z.input<typeof inviteSchema>, unknown, z.output<typeof inviteSchema>>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { full_name: "", phone: "", email: "", role: undefined },
  });
  const action = useMutation({
    mutationFn: (values: z.output<typeof inviteSchema>) =>
      unwrap(
        api.POST("/api/v1/admin/team/invite", {
          body: { ...values, email: values.email || null, role: values.role as TeamRole },
        }),
      ),
    onSuccess: async (result) => {
      onOpenChange(false);
      await onDone(result.sms_sent_to, result.member.full_name);
    },
    onError: (error) => {
      if (!(error instanceof ApiError)) return;
      const fields = fieldErrors(error);
      for (const key of ["full_name", "phone", "email"] as const) {
        if (fields[key]) form.setError(key, { message: fields[key] });
      }
    },
  });
  const { reset: resetForm } = form;
  const { reset: resetAction } = action;
  useEffect(() => {
    if (open) {
      resetForm({ full_name: "", phone: "", email: "", role: undefined });
      resetAction();
    }
  }, [open, resetForm, resetAction]);
  const errors = form.formState.errors;
  const failure =
    action.error && !errors.full_name && !errors.phone && !errors.email
      ? describeError(action.error)
      : null;

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      busy={action.isPending}
      title="Inviter un membre de l’équipe"
      firstFieldId={`${id}-nom`}
      description={
        <p>
          Le compte est créé et un code part par SMS au numéro indiqué : le membre choisit son mot
          de passe avec « Mot de passe oublié ou première connexion ». Le code n’est jamais montré à
          l’équipe. Un numéro qui a déjà un compte est refusé (un client n’est jamais promu).
        </p>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-3.5"
        onSubmit={(event) => void form.handleSubmit((values) => action.mutate(values))(event)}
      >
        {failure ? (
          <Alert tone="error" reference={failure.reference}>
            {failure.message}
          </Alert>
        ) : null}
        <Field id={`${id}-nom`} label="Nom complet" error={errors.full_name?.message}>
          <input
            {...fieldProps(`${id}-nom`, errors.full_name?.message)}
            type="text"
            autoComplete="off"
            className={inputClasses}
            {...form.register("full_name")}
          />
        </Field>
        <Field id={`${id}-tel`} label="Numéro de téléphone" error={errors.phone?.message}>
          <input
            {...fieldProps(`${id}-tel`, errors.phone?.message)}
            type="tel"
            autoComplete="off"
            className={inputClasses}
            {...form.register("phone")}
          />
        </Field>
        <Field id={`${id}-mail`} label="E-mail (facultatif)" error={errors.email?.message}>
          <input
            {...fieldProps(`${id}-mail`, errors.email?.message)}
            type="email"
            autoComplete="off"
            className={inputClasses}
            {...form.register("email")}
          />
        </Field>
        <RoleChoice
          id={`${id}-role`}
          error={errors.role?.message}
          register={form.register("role")}
        />
        <FormDialogButtons busy={action.isPending} confirm="Inviter" pending="Invitation…" />
      </form>
    </FormDialog>
  );
}

function RoleDialog({
  member,
  onOpenChange,
  onDone,
}: {
  member: Member | null;
  onOpenChange: (open: boolean) => void;
  onDone: (member: Member) => Promise<unknown>;
}) {
  const id = useId();
  const schema = z.object({
    role: z.enum(["support", "admin", "super_admin"], { message: "Choisissez un rôle." }),
    reason: reasonField(REASON_LIMITS.short.min, REASON_LIMITS.short.max),
  });
  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { role: undefined, reason: "" },
  });
  const action = useMutation({
    mutationFn: (values: z.output<typeof schema>) =>
      unwrap(
        api.PUT("/api/v1/admin/team/{member_id}/role", {
          params: { path: { member_id: member?.id ?? 0 } },
          body: { role: values.role as TeamRole, reason: values.reason },
        }),
      ),
    onSuccess: async (updated) => {
      onOpenChange(false);
      await onDone(updated);
    },
    onError: (error) => {
      if (!(error instanceof ApiError)) return;
      const fields = fieldErrors(error);
      if (fields.reason) form.setError("reason", { message: fields.reason });
    },
  });
  const open = member !== null;
  const { reset: resetForm } = form;
  const { reset: resetAction } = action;
  useEffect(() => {
    if (open) {
      resetForm({ role: undefined, reason: "" });
      resetAction();
    }
  }, [open, resetForm, resetAction]);
  const errors = form.formState.errors;
  const failure = action.error && !errors.reason ? describeError(action.error) : null;

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      busy={action.isPending}
      title={`Changer le rôle de ${member?.full_name ?? ""} ?`}
      firstFieldId={`${id}-role-${Math.max(
        0,
        TEAM_ROLES.findIndex((role) => role.value !== member?.role),
      )}`}
      description={
        <p>
          Rôle actuel : {member ? (ROLE_LABELS[member.role] ?? member.role) : ""}. L’effet est
          immédiat. Un admin ou un super admin devra activer la double authentification.
        </p>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-3.5"
        onSubmit={(event) => void form.handleSubmit((values) => action.mutate(values))(event)}
      >
        {failure ? (
          <Alert tone="error" reference={failure.reference}>
            {failure.message}
          </Alert>
        ) : null}
        <RoleChoice
          id={`${id}-role`}
          error={errors.role?.message}
          current={member?.role}
          register={form.register("role")}
        />
        <Field id={`${id}-motif`} label="Motif (obligatoire)" error={errors.reason?.message}>
          <textarea
            {...fieldProps(`${id}-motif`, errors.reason?.message)}
            rows={3}
            className={cn(inputClasses, "min-h-20 resize-y py-2.5")}
            {...form.register("reason")}
          />
        </Field>
        <FormDialogButtons
          busy={action.isPending}
          confirm="Changer le rôle"
          pending="Enregistrement…"
        />
      </form>
    </FormDialog>
  );
}

/** Libellé, champ et message d'erreur (le champ porte lui-même `fieldProps(id, error)`). */
function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-admin-label text-ink-muted">
        {label}
      </label>
      {children}
      <FieldError id={`${id}-erreur`} message={error} />
    </div>
  );
}

function fieldProps(id: string, error?: string) {
  return {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${id}-erreur` : undefined,
  } as const;
}

function RoleChoice({
  id,
  error,
  current,
  register,
}: {
  id: string;
  error?: string;
  current?: string;
  register: UseFormRegisterReturn;
}) {
  return (
    <fieldset aria-describedby={error ? `${id}-erreur` : undefined} className="flex flex-col gap-2">
      <legend className="text-admin-label text-ink-muted mb-1.5">Rôle (obligatoire)</legend>
      {TEAM_ROLES.map((role, index) => (
        <label
          key={role.value}
          className={cn(
            "text-admin-body text-ink border-line has-[:checked]:border-volt has-[:checked]:bg-volt-soft flex min-h-10 cursor-pointer items-center gap-2.5 rounded-[10px] border px-3",
            role.value === current && "cursor-not-allowed opacity-60",
          )}
        >
          <input
            id={`${id}-${index}`}
            type="radio"
            value={role.value}
            disabled={role.value === current}
            className="accent-volt size-4"
            {...register}
          />
          {role.label}
          {role.value === current ? " (actuel)" : ""}
        </label>
      ))}
      <FieldError id={`${id}-erreur`} message={error} />
    </fieldset>
  );
}
