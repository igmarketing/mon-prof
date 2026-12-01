"use server";

import { fieldErrorsOf, type FormState, formDataToObject } from "@/lib/forms/form-data";
import { aiSettingsFormSchema, checkAgainstModels } from "@/lib/forms/settings";
import { requireParent } from "@/server/auth/current";
import { getModelChoices } from "@/server/chatgpt/model-choices";
import { getDb } from "@/server/db";
import { describeError } from "@/server/prototype/errors";
import { findDefaultModel, saveSettings } from "@/server/settings";

/** Réglages IA par tâche : modèle et effort pris dans la liste des modèles du compte. */
export async function saveAiSettingsAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireParent("/parent/reglages");
  const parsed = aiSettingsFormSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrorsOf(parsed.error) };
  }
  let models;
  try {
    models = await getModelChoices();
  } catch (error) {
    return {
      status: "error",
      message: `Impossible de lire la liste des modèles : ${describeError(error).message}`,
    };
  }
  const errors = checkAgainstModels(parsed.data, models.choices, findDefaultModel(models.choices));
  if (Object.keys(errors).length > 0) {
    return { status: "error", message: "Certains choix ne sont pas acceptés.", fieldErrors: errors };
  }
  await saveSettings(getDb(), { tasks: parsed.data });
  return { status: "success", message: "Réglages enregistrés." };
}
