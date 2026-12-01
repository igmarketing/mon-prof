"use client";

import { useActionState } from "react";
import { unlockParentAction } from "@/app/actions/auth";
import { Button, Field, FormMessage } from "@/components/ui";
import { IDLE } from "@/lib/forms/form-data";

export function UnlockForm({ returnTo }: { returnTo: string }) {
  const [state, action, pending] = useActionState(unlockParentAction, IDLE);
  return (
    <form action={action} noValidate>
      <FormMessage status={state.status} message={state.message} />
      <input type="hidden" name="suite" value={returnTo} />
      <Field
        label="Mot de passe du parent"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        autoFocus
        errors={state.fieldErrors?.password}
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Vérification…" : "Ouvrir l'espace parent"}
      </Button>
    </form>
  );
}
