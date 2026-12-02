"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { deleteChildAction } from "@/app/actions/children";
import { Button, Card, ErrorList, FormMessage } from "@/components/ui";
import { confirmsChildName } from "@/lib/forms/child";
import { IDLE } from "@/lib/forms/form-data";

/**
 * Suppression du profil (espace parent) : définitive, avec la mémoire du prof. Deux gestes
 * pour éviter un clic de trop : ouvrir la confirmation, puis écrire le prénom de l'enfant.
 */
export function DeleteChildForm({ childId, firstName, girl }: { childId: string; firstName: string; girl: boolean }) {
  const [state, action, pending] = useActionState(deleteChildAction.bind(null, childId), IDLE);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const errors = state.fieldErrors?.confirmation;
  const confirmed = confirmsChildName(typed, firstName);
  const heading = useRef<HTMLHeadingElement>(null);

  // Lien « Supprimer » de la liste des profils : la page arrive en flux, le navigateur ne trouve
  // pas l'ancre tout seul.
  useEffect(() => {
    if (window.location.hash === "#supprimer") heading.current?.scrollIntoView({ block: "start" });
  }, []);

  return (
    <Card className="mt-8 border border-almost/40">
      <h2 id="supprimer" ref={heading} className="mb-2 scroll-mt-6 text-xl font-semibold">
        Supprimer ce profil
      </h2>
      <p className="mb-2 text-ink-soft">
        Efface {firstName} et tout ce qui {girl ? "la" : "le"} concerne : ses séances, ses exercices et ses réponses, sa
        progression, ses examens, ce qu&apos;{girl ? "elle" : "il"} a dit de l&apos;école, les alertes, et tout ce que le
        prof retient d&apos;{girl ? "elle" : "lui"} (mémoire de toutes les années).
      </p>
      <p className="mb-4 font-medium">C&apos;est définitif : on ne peut pas le récupérer.</p>

      {!open ? (
        <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
          Supprimer le profil de {firstName}…
        </Button>
      ) : (
        <form action={action}>
          <FormMessage status={state.status} message={state.message} />
          <label htmlFor="confirmation" className="mb-1 block font-medium">
            Pour confirmer, écris son prénom : {firstName}
          </label>
          <input
            id="confirmation"
            name="confirmation"
            autoComplete="off"
            autoFocus
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            aria-invalid={errors !== undefined}
            aria-describedby={errors !== undefined ? "confirmation-erreur" : undefined}
            className="mb-1 w-full rounded-xl border border-ink-soft/40 bg-white px-3 py-2 text-base text-ink aria-[invalid=true]:border-almost"
          />
          <ErrorList id="confirmation-erreur" errors={errors} />
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <Button type="submit" variant="danger" disabled={!confirmed || pending}>
              {pending ? "Suppression…" : "Supprimer définitivement"}
            </Button>
            <Button
              type="button"
              variant="link"
              disabled={pending}
              onClick={() => {
                setOpen(false);
                setTyped("");
              }}
            >
              Annuler
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
