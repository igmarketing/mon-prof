import { listModels, type ModelInfo } from "./models";

/** La liste des modèles change rarement : cache d'une heure (voir docs/ia-modeles.md). */
const TTL_MS = 60 * 60 * 1000;

let cache: { at: number; models: ModelInfo[] } | null = null;

export async function getModels({ refresh = false } = {}): Promise<ModelInfo[]> {
  if (!refresh && cache !== null && Date.now() - cache.at < TTL_MS) {
    return cache.models;
  }
  const models = await listModels();
  cache = { at: Date.now(), models };
  return models;
}

/** Niveaux d'effort acceptés par un modèle (champ `supported_reasoning_levels`). */
export function reasoningLevelsOf(model: ModelInfo): string[] {
  const value = model.raw.supported_reasoning_levels;
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((level: unknown) => {
    if (typeof level === "string") {
      return [level];
    }
    if (typeof level === "object" && level !== null && "effort" in level) {
      const effort = (level as { effort: unknown }).effort;
      return typeof effort === "string" ? [effort] : [];
    }
    return [];
  });
}
