import { connection } from "next/server";
import { z } from "zod";
import { sessionForApi } from "@/server/auth/current";
import { getChild } from "@/server/children/repository";
import { getDb } from "@/server/db";
import { loadSettings } from "@/server/settings";
import { dictationToSpeak } from "@/server/tutor/repository";
import { AzureTtsSession, azureConfigFromEnv } from "@/server/voice/azure-tts";
import { playbackRateFor } from "@/server/voice/ssml";

/**
 * Fait entendre le mot de la dictée en cours (bouton 🔊 du tableau), avec la voix du prof.
 * Le mot reste côté serveur : le tableau ne reçoit que le son.
 */

/** Cache en mémoire : un mot de la liste ne consomme le quota Azure qu'une fois par voix. */
const store = globalThis as typeof globalThis & { __monProfDictee?: Map<string, Buffer> };
const cache = (store.__monProfDictee ??= new Map());
const MAX_CACHE = 300;

const querySchema = z.object({ sessionId: z.uuid(), exerciseId: z.uuid() });

export async function GET(request: Request): Promise<Response> {
  await connection();
  if ((await sessionForApi()) === null) {
    return Response.json({ error: "Connexion requise." }, { status: 401 });
  }
  const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) {
    return Response.json({ error: "Requête invalide." }, { status: 400 });
  }
  const db = getDb();
  const dictation = await dictationToSpeak(db, query.data.sessionId, query.data.exerciseId);
  const child = dictation === null ? null : await getChild(db, dictation.childId);
  if (dictation === null || child === null) {
    return Response.json({ error: "Aucune dictée en cours." }, { status: 404 });
  }
  const { voice } = await loadSettings(db);
  const voiceName = voice[child.tutorAvatar];
  const key = `${voiceName}|${voice.ratePercent}|${dictation.text}`;
  let audio = cache.get(key);
  if (audio === undefined) {
    let session: AzureTtsSession | null = null;
    try {
      session = new AzureTtsSession(azureConfigFromEnv());
      audio = (await session.synthesize(`${dictation.text}.`, voiceName, voice.ratePercent)).audio;
      if (cache.size >= MAX_CACHE) cache.clear();
      cache.set(key, audio);
    } catch {
      return Response.json({ error: "Voix indisponible." }, { status: 502 });
    } finally {
      session?.close();
    }
  }
  return new Response(new Uint8Array(audio), {
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "private, no-store",
      "X-Playback-Rate": String(playbackRateFor(voiceName, voice.ratePercent)),
    },
  });
}
