import { AI_TASKS, type AiTask } from "@mon-prof/db/constants";
import { z } from "zod";
import { checkbox } from "./form-data";

/** Effort de raisonnement : la liste vient du modèle, on ne vérifie ici que la forme. */
export const EFFORT_PATTERN = /^[a-z][a-z0-9_-]{0,31}$/;
/** Identifiant d'un modèle (`slug`) tel que renvoyé par `/v1/models`. */
export const MODEL_SLUG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;

const taskFormSchema = z.object({
  /** Vide = modèle par défaut. */
  model: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .pipe(z.string().regex(MODEL_SLUG_PATTERN, "Modèle invalide.").nullable()),
  effort: z.string().regex(EFFORT_PATTERN, "Effort invalide."),
  fast: checkbox,
});

/** Formulaire « Réglages IA » : un modèle, un effort et le mode rapide par tâche. */
export const aiSettingsFormSchema = z.object(
  Object.fromEntries(AI_TASKS.map((task) => [task, taskFormSchema])) as Record<
    AiTask,
    typeof taskFormSchema
  >,
);
export type AiSettingsForm = z.infer<typeof aiSettingsFormSchema>;

export interface ModelChoice {
  slug: string;
  displayName: string;
  reasoningLevels: string[];
  fastTier: { id: string; description: string } | null;
}

/**
 * Vérifie les choix contre la liste des modèles du compte : modèle offert et effort
 * accepté par ce modèle. Rend les erreurs par champ (`conversation.effort`, etc.).
 */
export function checkAgainstModels(
  form: AiSettingsForm,
  models: readonly ModelChoice[],
  defaultModelSlug: string | null,
): Partial<Record<string, string[]>> {
  const errors: Partial<Record<string, string[]>> = {};
  for (const task of AI_TASKS) {
    const { model, effort } = form[task];
    const slug = model ?? defaultModelSlug;
    const info = models.find((m) => m.slug === slug);
    if (model !== null && info === undefined) {
      errors[`${task}.model`] = ["Ce modèle n'est plus offert par le compte ChatGPT."];
      continue;
    }
    if (info !== undefined && info.reasoningLevels.length > 0 && !info.reasoningLevels.includes(effort)) {
      errors[`${task}.effort`] = [`Effort non accepté par ${info.displayName}.`];
    }
  }
  return errors;
}
