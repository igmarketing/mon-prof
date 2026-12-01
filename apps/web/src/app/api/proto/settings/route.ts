import { connection } from "next/server";
import { z } from "zod";
import { fastTierOf, getModels, reasoningLevelsOf } from "@/server/chatgpt/models-cache";
import { REASONING_EFFORT_PATTERN } from "@/server/chatgpt/responses";
import { describeError } from "@/server/prototype/errors";
import {
  DEFAULT_MODEL_DISPLAY_NAME,
  loadSettings,
  resolveModel,
  SPEECH_ENGINES,
  saveSettings,
  type Settings,
} from "@/server/settings";
import { getSpeechServiceInfo } from "@/server/voice/speech-service";

async function snapshot(refresh: boolean) {
  const settings = await loadSettings();
  const [models, speechService] = await Promise.all([
    getModels({ refresh }),
    getSpeechServiceInfo(),
  ]);
  return {
    settings,
    speechService,
    defaultModelDisplayName: DEFAULT_MODEL_DISPLAY_NAME,
    resolvedConversationModel: resolveModel(settings, "conversation", models),
    models: models.map((m) => ({
      slug: m.slug,
      displayName: m.displayName,
      reasoningLevels: reasoningLevelsOf(m),
      fastTier: fastTierOf(m),
    })),
  };
}

/** Réglages du prototype + liste des modèles offerts au compte. */
export async function GET(request: Request): Promise<Response> {
  await connection();
  const refresh = new URL(request.url).searchParams.get("refresh") === "1";
  try {
    return Response.json(await snapshot(refresh));
  } catch (error) {
    return Response.json(describeError(error), { status: 502 });
  }
}

const updateSchema = z.object({
  conversation: z
    .object({
      model: z.string().min(1).nullable(),
      effort: z.string().regex(REASONING_EFFORT_PATTERN),
      fast: z.boolean(),
    })
    .optional(),
  voice: z
    .object({
      femme: z.string().regex(/^fr-CA-[A-Za-z]+(:[A-Za-z]+)?$/),
      homme: z.string().regex(/^fr-CA-[A-Za-z]+(:[A-Za-z]+)?$/),
      ratePercent: z.number().int().min(-50).max(50),
    })
    .optional(),
  speech: z
    .object({
      engine: z.enum(SPEECH_ENGINES),
      compare: z.boolean(),
      whisperModel: z
        .string()
        .regex(/^[a-z0-9][a-z0-9.-]{0,63}$/)
        .nullable(),
    })
    .optional(),
});

export async function PUT(request: Request): Promise<Response> {
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Réglages invalides." }, { status: 400 });
  }
  const current = await loadSettings();
  const next: Settings = {
    ...current,
    tasks: {
      ...current.tasks,
      conversation: parsed.data.conversation ?? current.tasks.conversation,
    },
    voice: parsed.data.voice ?? current.voice,
    speech: parsed.data.speech ?? current.speech,
  };
  await saveSettings(next);
  try {
    return Response.json(await snapshot(false));
  } catch (error) {
    return Response.json(describeError(error), { status: 502 });
  }
}
