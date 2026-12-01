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

/** Moteurs de reconnaissance vocale : Azure fr-CA (défaut) ou Whisper (VPS, relais). */
export const SPEECH_ENGINES = ["whisper", "azure"] as const;
export type SpeechEngine = (typeof SPEECH_ENGINES)[number];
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
  /**
   * Mode rapide (« Fast ») : niveau de service plus rapide offert par le modèle
   * (champ `service_tiers`). Ignoré si le modèle n'en offre pas.
   */
  fast: z.boolean().default(false),
});

/** En conversation, l'enfant attend : le mode rapide est activé par défaut. */
const conversationSettingSchema = taskSettingSchema.extend({
  fast: z.boolean().default(true),
});

export const settingsSchema = z.object({
  version: z.literal(1),
  tasks: z.object({
    conversation: conversationSettingSchema,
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
  /** Reconnaissance vocale de l'enfant. Ajouté après coup : valeur par défaut si absent. */
  speech: z
    .object({
      engine: z.enum(SPEECH_ENGINES),
      /** Prototype : lancer les deux moteurs et afficher les deux transcriptions. */
      compare: z.boolean(),
      /** Modèle Whisper choisi parmi ceux du service `speech` ; `null` = défaut du service. */
      whisperModel: z
        .string()
        .regex(/^[a-z0-9][a-z0-9.-]{0,63}$/)
        .nullable()
        .default(null),
    })
    // Choix du parent (2026-12-01) : Azure fr-CA, Whisper en relais automatique.
    .default({ engine: "azure", compare: false, whisperModel: null }),
});

export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  tasks: {
    conversation: { model: null, effort: "high", fast: true },
    generation: { model: null, effort: "high", fast: false },
    correction: { model: null, effort: "high", fast: false },
    bilan: { model: null, effort: "high", fast: false },
  },
  voice: {
    femme: "fr-CA-SylvieNeural",
    homme: "fr-CA-ThierryNeural",
    ratePercent: -8,
  },
  speech: { engine: "azure", compare: false, whisperModel: null },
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
