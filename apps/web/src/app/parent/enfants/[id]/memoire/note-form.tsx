"use client";

import { useActionState } from "react";
import { addMemoryNoteAction } from "@/app/actions/memory";
import { Button, FormMessage } from "@/components/ui";
import { IDLE } from "@/lib/forms/form-data";

/** Note du parent pour la mémoire du prof (banque profil). */
export function NoteForm({ childId, firstName }: { childId: string; firstName: string }) {
  const [state, action, pending] = useActionState(addMemoryNoteAction.bind(null, childId), IDLE);
  return (
    <form action={action}>
      <FormMessage status={state.status} message={state.message} />
      <label htmlFor="note" className="mb-1 block font-medium">
        Une note pour le prof
      </label>
      <p id="note-aide" className="mb-2 text-sm text-ink-soft">
        Ex. « {firstName} a eu une journée difficile à l&apos;école » ou « {firstName} adore les dinosaures depuis cette semaine ».
      </p>
      <textarea
        id="note"
        name="note"
        rows={3}
        maxLength={600}
        required
        aria-describedby="note-aide"
        defaultValue={state.status === "error" ? String(state.values?.note ?? "") : ""}
        key={state.status === "success" ? state.message : "note"}
        className="mb-3 block w-full rounded-xl border border-ink-soft/40 bg-surface p-3"
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Envoi à la mémoire…" : "Garder cette note"}
      </Button>
    </form>
  );
}
