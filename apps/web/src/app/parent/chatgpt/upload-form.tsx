"use client";

import { useActionState } from "react";
import { uploadChatGptCredentialsAction } from "@/app/actions/chatgpt";
import { Button, FormMessage } from "@/components/ui";
import { IDLE } from "@/lib/forms/form-data";

export function UploadForm() {
  const [state, action, pending] = useActionState(uploadChatGptCredentialsAction, IDLE);
  return (
    <form action={action}>
      <FormMessage status={state.status} message={state.message} />
      <label htmlFor="identifiants" className="mb-1 block font-medium">
        Fichier d&apos;identifiants (ex. vps-credentials.json)
      </label>
      <input
        id="identifiants"
        name="credentials"
        type="file"
        accept="application/json,.json"
        required
        className="mb-4 block w-full"
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Installation…" : "Installer la connexion"}
      </Button>
    </form>
  );
}
