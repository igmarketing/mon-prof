import type { ModelChoice } from "@/lib/forms/settings";
import type { ModelInfo } from "./models";
import { fastTierOf, getModels, reasoningLevelsOf } from "./models-cache";

/** Modèles du compte, avec ce que l'écran de réglages en montre (niveaux d'effort, mode Fast). */
export async function getModelChoices({ refresh = false } = {}): Promise<{
  raw: ModelInfo[];
  choices: ModelChoice[];
}> {
  const raw = await getModels({ refresh });
  return { raw, choices: raw.map(toModelChoice) };
}

export function toModelChoice(model: ModelInfo): ModelChoice {
  return {
    slug: model.slug,
    displayName: model.displayName,
    reasoningLevels: reasoningLevelsOf(model),
    fastTier: fastTierOf(model),
  };
}
