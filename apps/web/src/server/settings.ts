import path from "node:path";
import { AI_TASKS, type AiTask, aiTaskSettings, appSettings, type Database } from "@mon-prof/db";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { ModelInfo } from "./chatgpt/models";
import { REASONING_EFFORT_PATTERN } from "./chatgpt/responses";
import { MODEL_SLUG_PATTERN } from "@/lib/forms/settings";
import { readJsonFile } from "./files";
import { dataDir } from "./paths";

/**
 * Réglages modifiables par l'admin, stockés dans PostgreSQL (tables `ai_task_settings`
 * et `app_settings`). Relus à chaque requête avec un cache de 30 s : un changement
 * s'applique sans redémarrage (docs/ia-modeles.md).
 */

export { AI_TASKS, type AiTask };

/** Moteurs de reconnaissance vocale : Azure fr-CA (défaut) ou Whisper (VPS, relais). */
export const SPEECH_ENGINES = ["whisper", "azure"] as const;
export type SpeechEngine = (typeof SPEECH_ENGINES)[number];

/**
 * Modèle par défaut, désigné par son nom affiché (jamais par un identifiant codé en dur).
 * Utilisé seulement tant que l'admin n'a rien choisi.
 */
export const DEFAULT_MODEL_DISPLAY_NAME = "GPT-6.1 Terra";

export const taskSettingSchema = z.object({
  /** Identifiant (`slug`) choisi par l'admin dans la liste des modèles, ou `null` = défaut. */
  model: z.string().regex(MODEL_SLUG_PATTERN).nullable(),
  effort: z.string().regex(REASONING_EFFORT_PATTERN),
  /**
   * Mode rapide (« Fast ») : niveau de service plus rapide offert par le modèle
   * (champ `service_tiers`). Ignoré si le modèle n'en offre pas.
   */
  fast: z.boolean(),
});
export type TaskSetting = z.infer<typeof taskSettingSchema>;

export const VOICE_NAME_PATTERN = /^fr-CA-[A-Za-z]+(:[A-Za-z]+)?$/;

export const voiceSettingsSchema = z.object({
  femme: z.string().regex(VOICE_NAME_PATTERN),
  homme: z.string().regex(VOICE_NAME_PATTERN),
  /** Débit en pourcentage (négatif = plus lent). */
  ratePercent: z.number().int().min(-50).max(50),
});

export const speechSettingsSchema = z.object({
  engine: z.enum(SPEECH_ENGINES),
  /** Prototype : lancer les deux moteurs et afficher les deux transcriptions. */
  compare: z.boolean(),
  /** Modèle Whisper choisi parmi ceux du service `speech` ; `null` = défaut du service. */
  whisperModel: z
    .string()
    .regex(/^[a-z0-9][a-z0-9.-]{0,63}$/)
    .nullable(),
});

export interface Settings {
  tasks: Record<AiTask, TaskSetting>;
  voice: z.infer<typeof voiceSettingsSchema>;
  speech: z.infer<typeof speechSettingsSchema>;
}

export const DEFAULT_SETTINGS: Settings = {
  tasks: {
    // En conversation, l'enfant attend : le mode rapide est activé par défaut.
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
  // Choix du parent (2026-12-01) : Azure fr-CA, Whisper en relais automatique.
  speech: { engine: "azure", compare: false, whisperModel: null },
};

const CACHE_TTL_MS = 30_000;
let cache: { at: number; settings: Settings } | null = null;

export function invalidateSettingsCache(): void {
  cache = null;
}

/** Réglages actuels : valeurs en base, sinon valeurs par défaut (valeur invalide = défaut). */
export async function loadSettings(db: Database): Promise<Settings> {
  if (cache !== null && Date.now() - cache.at < CACHE_TTL_MS) {
    return cache.settings;
  }
  const [taskRows, appRows] = await Promise.all([
    db.select().from(aiTaskSettings),
    db.select().from(appSettings),
  ]);
  const tasks = { ...DEFAULT_SETTINGS.tasks };
  for (const row of taskRows) {
    const parsed = taskSettingSchema.safeParse({
      model: row.model,
      effort: row.effort,
      fast: row.fast,
    });
    if (parsed.success) {
      tasks[row.task] = parsed.data;
    }
  }
  const byKey = new Map(appRows.map((row) => [row.key, row.value]));
  const voice = voiceSettingsSchema.safeParse(byKey.get("voice"));
  const speech = speechSettingsSchema.safeParse(byKey.get("speech"));
  const settings: Settings = {
    tasks,
    voice: voice.success ? voice.data : DEFAULT_SETTINGS.voice,
    speech: speech.success ? speech.data : DEFAULT_SETTINGS.speech,
  };
  cache = { at: Date.now(), settings };
  return settings;
}

/** Enregistre les réglages donnés (les autres ne changent pas). */
export async function saveSettings(
  db: Database,
  update: {
    tasks?: Partial<Record<AiTask, TaskSetting>>;
    voice?: Settings["voice"];
    speech?: Settings["speech"];
  },
): Promise<void> {
  await db.transaction(async (tx) => {
    for (const task of AI_TASKS) {
      const value = update.tasks?.[task];
      if (value === undefined) {
        continue;
      }
      const valid = taskSettingSchema.parse(value);
      await tx
        .insert(aiTaskSettings)
        .values({ task, ...valid })
        .onConflictDoUpdate({
          target: aiTaskSettings.task,
          set: { model: valid.model, effort: valid.effort, fast: valid.fast, updatedAt: sql`now()` },
        });
    }
    const appValues: { key: string; value: unknown }[] = [];
    if (update.voice !== undefined) {
      appValues.push({ key: "voice", value: voiceSettingsSchema.parse(update.voice) });
    }
    if (update.speech !== undefined) {
      appValues.push({ key: "speech", value: speechSettingsSchema.parse(update.speech) });
    }
    for (const { key, value } of appValues) {
      await tx
        .insert(appSettings)
        .values({ key, value })
        .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: sql`now()` } });
    }
  });
  invalidateSettingsCache();
}

export type ModelSource = "chosen" | "default" | "fallback";

export interface ResolvedModel {
  slug: string;
  source: ModelSource;
}

/**
 * Modèle à utiliser pour une tâche : choix de l'admin s'il est encore offert, sinon le
 * modèle par défaut (par son nom affiché), sinon le premier modèle de la liste.
 * L'enfant n'est jamais bloqué ; l'espace parent signale le remplacement.
 */
export function resolveTaskModel(
  settings: Settings,
  task: AiTask,
  models: readonly ModelSummary[],
): ResolvedModel | null {
  const chosen = settings.tasks[task].model;
  if (chosen !== null && models.some((m) => m.slug === chosen)) {
    return { slug: chosen, source: "chosen" };
  }
  const byName = findDefaultModel(models);
  if (byName !== null) {
    return { slug: byName, source: chosen === null ? "default" : "fallback" };
  }
  const first = models[0];
  return first === undefined ? null : { slug: first.slug, source: "fallback" };
}

type ModelSummary = Pick<ModelInfo, "slug" | "displayName">;

/** Identifiant du modèle par défaut (trouvé par son nom affiché), ou `null` s'il n'est pas offert. */
export function findDefaultModel(models: readonly ModelSummary[]): string | null {
  const wanted = DEFAULT_MODEL_DISPLAY_NAME.toLocaleLowerCase("fr-CA");
  return models.find((m) => m.displayName.toLocaleLowerCase("fr-CA") === wanted)?.slug ?? null;
}

/** Raccourci : identifiant du modèle à utiliser, ou `null` si aucun n'est offert. */
export function resolveModel(
  settings: Settings,
  task: AiTask,
  models: readonly ModelSummary[],
): string | null {
  return resolveTaskModel(settings, task, models)?.slug ?? null;
}

/** Ancien format du prototype (phase 1) : fichier `data/settings.json`. */
const legacyFileSchema = z.object({
  version: z.literal(1),
  tasks: z.object({
    conversation: taskSettingSchema,
    generation: taskSettingSchema,
    correction: taskSettingSchema,
    bilan: taskSettingSchema,
  }),
  voice: voiceSettingsSchema,
  speech: speechSettingsSchema.optional(),
});

/**
 * Au premier démarrage avec la base : reprend les réglages du prototype (`data/settings.json`)
 * si la base n'en contient encore aucun. Le fichier n'est ni modifié ni supprimé.
 */
export async function importLegacySettingsFile(db: Database): Promise<boolean> {
  const [{ count }] = await db
    .select({ count: sql<number>`(select count(*) from ${aiTaskSettings}) + (select count(*) from ${appSettings})` })
    .from(sql`(select 1) as one`);
  if (Number(count) > 0) {
    return false;
  }
  const raw = await readJsonFile(path.join(dataDir(), "settings.json")).catch(() => null);
  const parsed = legacyFileSchema.safeParse(raw);
  if (!parsed.success) {
    return false;
  }
  await saveSettings(db, {
    tasks: parsed.data.tasks,
    voice: parsed.data.voice,
    speech: parsed.data.speech ?? DEFAULT_SETTINGS.speech,
  });
  return true;
}
