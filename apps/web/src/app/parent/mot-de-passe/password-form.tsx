"use client";

import { useActionState } from "react";
import { changePasswordAction } from "@/app/actions/auth";
import { Button, Field, FormMessage } from "@/components/ui";
import { IDLE } from "@/lib/forms/form-data";

export function PasswordForm({ temporary }: { temporary: boolean }) {
  const [state, action, pending] = useActionState(changePasswordAction, IDLE);
  const errors = state.fieldErrors ?? {};
  return (
    <form action={action} noValidate>
      <FormMessage status={state.status} message={state.message} />
      <Field
        label={temporary ? "Mot de passe temporaire" : "Mot de passe actuel"}
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        required
        errors={errors.currentPassword}
      />
      <Field
        label="Nouveau mot de passe"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        required
        minLength={12}
        errors={errors.newPassword}
        hint="12 caractères minimum."
      />
      <Field
        label="Confirmer le nouveau mot de passe"
        name="confirmation"
        type="password"
        autoComplete="new-password"
        required
        errors={errors.confirmation}
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Enregistrement…" : "Changer le mot de passe"}
      </Button>
    </form>
  );
}
