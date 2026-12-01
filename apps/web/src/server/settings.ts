import path from "node:path";
import { z } from "zod";
import { REASONING_EFFORT_PATTERN } from "./chatgpt/responses";
import type { ModelInfo } from "./chatgpt/models";
import { readJsonFile, writeFileAtomic } from "./files";
import { dataDir } from "./paths";

/**
 * Réglages modifiables par l'admin. Prototype (phase 1) : fichier JSON dans
 * `data/`. En phase 2, ils passeront dans la table `settings` de PostgreSQL.
 */

export const AI_TASKS = ["conversation", "generation", "correction", "bilan"] as const;
export type AiTask = (typeof AI_TASKS)[number];

/**
 * Modèle par défaut, désigné par son nom affiché (jamais par un identifiant codé en dur).
 * Utilisé seulement tant que l'admin n'a rien choisi.
 */
export const DEFAULT_MODEL_DISPLAY_NAME = "GPT-6.1 Terra";

const taskSettingSchema = z.object({
  /** Identifiant (`slug`) choisi par l'admin dans la liste des modèles, ou `null` = défaut. */
  model: z.string().min(1).nullable(),
  effort: z.string().regex(REASONING_EFFORT_PATTERN),
});

export const settingsSchema = z.object({
  version: z.literal(1),
  tasks: z.object({
    conversation: taskSettingSchema,
    generation: taskSettingSchema,
    correction: taskSettingSchema,
    bilan: taskSettingSchema,
  }),
  voice: z.object({
    femme: z.string().min(1),
    homme: z.string().min(1),
    /** Débit en pourcentage (négatif = plus lent). */
    ratePercent: z.number().int().min(-50).max(50),
  }),
});

export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  tasks: {
    conversation: { model: null, effort: "high" },
    generation: { model: null, effort: "high" },
    correction: { model: null, effort: "high" },
    bilan: { model: null, effort: "high" },
  },
  voice: {
    femme: "fr-CA-SylvieNeural",
    homme: "fr-CA-ThierryNeural",
    ratePercent: -8,
  },
};

function settingsPath(): string {
  return path.join(dataDir(), "settings.json");
}

export async function loadSettings(): Promise<Settings> {
  const raw = await readJsonFile(settingsPath());
  if (raw === null) {
    return DEFAULT_SETTINGS;
  }
  const parsed = settingsSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_SETTINGS;
}

export async function saveSettings(settings: Settings): Promise<Settings> {
  const valid = settingsSchema.parse(settings);
  await writeFileAtomic(settingsPath(), `${JSON.stringify(valid, null, 2)}\n`, 0o600);
  return valid;
}

/** Modèle à utiliser pour une tâche : choix de l'admin, sinon le modèle par défaut s'il est offert. */
export function resolveModel(
  settings: Settings,
  task: AiTask,
  models: readonly ModelInfo[],
): string | null {
  const chosen = settings.tasks[task].model;
  if (chosen !== null) {
    return chosen;
  }
  const wanted = DEFAULT_MODEL_DISPLAY_NAME.toLocaleLowerCase("fr-CA");
  const match = models.find(
    (m) => m.displayName.toLocaleLowerCase("fr-CA") === wanted,
  );
  return match?.slug ?? null;
}
