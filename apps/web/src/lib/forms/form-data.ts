import { z } from "zod";

/**
 * Convertit un FormData en objet simple pour la validation Zod.
 * - `a.b` devient `{ a: { b } }` ;
 * - les clés listées dans `arrays` deviennent des tableaux (cases à cocher multiples) ;
 * - les fichiers sont ignorés.
 */
export function formDataToObject(
  formData: FormData,
  { arrays = [] }: { arrays?: readonly string[] } = {},
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of arrays) {
    result[key] = [];
  }
  for (const [key, value] of formData.entries()) {
    if (typeof value !== "string" || key.startsWith("$ACTION")) {
      continue;
    }
    if (arrays.includes(key)) {
      (result[key] as string[]).push(value);
      continue;
    }
    const parts = key.split(".");
    let target = result;
    for (const part of parts.slice(0, -1)) {
      const next = target[part];
      if (typeof next !== "object" || next === null || Array.isArray(next)) {
        target[part] = {};
      }
      target = target[part] as Record<string, unknown>;
    }
    target[parts[parts.length - 1]] = value;
  }
  return result;
}

/** Case à cocher : présente (« on ») = vrai, absente = faux. */
export const checkbox = z.preprocess(
  (value) => value === "on" || value === "true" || value === true,
  z.boolean(),
);

/** Texte libre facultatif : vide = `null`. */
export function optionalText(max: number, label: string) {
  return z
    .string()
    .trim()
    .max(max, `${label} : ${max} caractères au maximum.`)
    .optional()
    .transform((value) => (value === undefined || value === "" ? null : value));
}

/** État renvoyé par une action de formulaire (`useActionState`). */
export interface FormState {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Partial<Record<string, string[]>>;
  /** Valeurs envoyées, pour remplir de nouveau le formulaire après une erreur. */
  values?: Record<string, unknown>;
}

export const IDLE: FormState = { status: "idle" };

/**
 * Erreurs par champ (`a.b` pour les champs imbriqués). Un seul message par champ :
 * le premier, qui dit quoi corriger d'abord.
 */
export function fieldErrorsOf(error: z.ZodError): Partial<Record<string, string[]>> {
  const errors: Partial<Record<string, string[]>> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "_";
    errors[key] ??= [issue.message];
  }
  return errors;
}
