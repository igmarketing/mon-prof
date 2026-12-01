import { TUTOR_AVATARS } from "@mon-prof/db/constants";
import { connection } from "next/server";
import { z } from "zod";
import { sessionForApi } from "@/server/auth/current";
import { getDb } from "@/server/db";
import { loadSettings } from "@/server/settings";
import { AzureTtsSession, azureConfigFromEnv } from "@/server/voice/azure-tts";

/**
 * Courte présentation d'un prof, pour que l'enfant choisisse en écoutant les deux voix
 * (docs/voix-avatar.md). Même phrase pour les deux avatars ; aucun accord à faire.
 */
const PRESENTATION = "Bonjour ! Je serai ton prof. On va apprendre ensemble, une petite étape à la fois.";

/** Cache en mémoire : la même phrase ne consomme le quota Azure qu'une fois par voix. */
const store = globalThis as typeof globalThis & { __monProfPresentation?: Map<string, Buffer> };
const cache = (store.__monProfPresentation ??= new Map());

const querySchema = z.object({ avatar: z.enum(TUTOR_AVATARS) });

export async function GET(request: Request): Promise<Response> {
  await connection();
  if ((await sessionForApi()) === null) {
    return Response.json({ error: "Connexion requise." }, { status: 401 });
  }
  const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) {
    return Response.json({ error: "Avatar inconnu." }, { status: 400 });
  }
  const { voice } = await loadSettings(getDb());
  const voiceName = voice[query.data.avatar];
  const key = `${voiceName}|${voice.ratePercent}`;
  let audio = cache.get(key);
  if (audio === undefined) {
    let session: AzureTtsSession | null = null;
    try {
      session = new AzureTtsSession(azureConfigFromEnv());
      audio = (await session.synthesize(PRESENTATION, voiceName, voice.ratePercent)).audio;
      cache.set(key, audio);
    } catch {
      return Response.json({ error: "Voix indisponible." }, { status: 502 });
    } finally {
      session?.close();
    }
  }
  return new Response(new Uint8Array(audio), {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=3600" },
  });
}
