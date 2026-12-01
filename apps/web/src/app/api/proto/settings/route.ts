import { connection } from "next/server";
import { z } from "zod";
import { sessionForApi } from "@/server/auth/current";
import { isParentModeActive } from "@/server/auth/policy";
import { getModelChoices } from "@/server/chatgpt/model-choices";
import { getDb } from "@/server/db";
import { describeError } from "@/server/prototype/errors";
import {
  DEFAULT_MODEL_DISPLAY_NAME,
  loadSettings,
  resolveModel,
  saveSettings,
  speechSettingsSchema,
  taskSettingSchema,
  voiceSettingsSchema,
} from "@/server/settings";
import { getSpeechServiceInfo } from "@/server/voice/speech-service";

async function snapshot(refresh: boolean) {
  const settings = await loadSettings(getDb());
  const [{ raw, choices }, speechService] = await Promise.all([
    getModelChoices({ refresh }),
    getSpeechServiceInfo(),
  ]);
  return {
    settings,
    speechService,
    defaultModelDisplayName: DEFAULT_MODEL_DISPLAY_NAME,
    resolvedConversationModel: resolveModel(settings, "conversation", raw),
    models: choices,
  };
}

const unauthorized = () =>
  Response.json({ error: "Connexion requise." }, { status: 401 });

/** Réglages du prototype + liste des modèles offerts au compte. */
export async function GET(request: Request): Promise<Response> {
  await connection();
  if ((await sessionForApi()) === null) {
    return unauthorized();
  }
  const refresh = new URL(request.url).searchParams.get("refresh") === "1";
  try {
    return Response.json(await snapshot(refresh));
  } catch (error) {
    return Response.json(describeError(error), { status: 502 });
  }
}

const updateSchema = z.object({
  conversation: taskSettingSchema.optional(),
  voice: voiceSettingsSchema.optional(),
  speech: speechSettingsSchema.optional(),
});

/** Changer les réglages : espace parent déverrouillé seulement (mot de passe saisi il y a < 10 min). */
export async function PUT(request: Request): Promise<Response> {
  const context = await sessionForApi();
  if (context === null) {
    return unauthorized();
  }
  if (!isParentModeActive(context.session.parentVerifiedAt, new Date())) {
    return Response.json(
      { error: "Espace parent verrouillé : ouvre l'espace parent (mot de passe), puis réessaie." },
      { status: 403 },
    );
  }
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Réglages invalides." }, { status: 400 });
  }
  const { conversation, voice, speech } = parsed.data;
  await saveSettings(getDb(), {
    tasks: conversation === undefined ? undefined : { conversation },
    voice,
    speech,
  });
  try {
    return Response.json(await snapshot(false));
  } catch (error) {
    return Response.json(describeError(error), { status: 502 });
  }
}
