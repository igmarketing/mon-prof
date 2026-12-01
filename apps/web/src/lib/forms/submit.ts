import { type FormEvent, startTransition } from "react";

/**
 * Envoie un formulaire à une action (`useActionState`) sans la remise à zéro automatique
 * de React 19 : les choix restent affichés après l'enregistrement ou une erreur.
 * L'attribut `action` du formulaire reste en place si JavaScript n'est pas chargé.
 */
export function submitWithoutReset(dispatch: (formData: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => dispatch(formData));
  };
}
