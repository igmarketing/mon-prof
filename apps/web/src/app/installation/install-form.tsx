"use client";

import { useActionState } from "react";
import { installAction } from "@/app/actions/auth";
import { Button, Field, FormMessage } from "@/components/ui";
import { IDLE } from "@/lib/forms/form-data";

export function InstallForm() {
  const [state, action, pending] = useActionState(installAction, IDLE);
  const errors = state.fieldErrors ?? {};
  return (
    <form action={action} noValidate>
      <FormMessage status={state.status} message={state.message} />
      <Field
        label="Jeton d'installation"
        name="token"
        autoComplete="off"
        spellCheck={false}
        required
        errors={errors.token}
        hint="Il est affiché dans les journaux du service web (Coolify) ou du terminal de « pnpm dev »."
      />
      <Field
        label="Nom d'utilisateur"
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        required
        defaultValue={typeof state.values?.username === "string" ? state.values.username : ""}
        errors={errors.username}
      />
      <Field
        label="Mot de passe"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={12}
        errors={errors.password}
        hint="12 caractères minimum. Une phrase facile à retenir fait très bien l'affaire."
      />
      <Field
        label="Confirmer le mot de passe"
        name="confirmation"
        type="password"
        autoComplete="new-password"
        required
        errors={errors.confirmation}
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Création…" : "Créer le compte"}
      </Button>
    </form>
  );
}
