"use client";

import { useActionState } from "react";
import { loginAction } from "@/app/actions/auth";
import { Button, Field, FormMessage } from "@/components/ui";
import { IDLE } from "@/lib/forms/form-data";

export function LoginForm({ returnTo }: { returnTo: string }) {
  const [state, action, pending] = useActionState(loginAction, IDLE);
  const errors = state.fieldErrors ?? {};
  return (
    <form action={action} noValidate>
      <FormMessage status={state.status} message={state.message} />
      <input type="hidden" name="suite" value={returnTo} />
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
        autoComplete="current-password"
        required
        errors={errors.password}
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Connexion…" : "Se connecter"}
      </Button>
      <p className="mt-6 text-sm text-ink-soft">
        Mot de passe oublié ? Dans le terminal du service web :{" "}
        <code className="rounded bg-bg px-1">pnpm admin:reset-password &lt;nom&gt;</code>
      </p>
    </form>
  );
}
