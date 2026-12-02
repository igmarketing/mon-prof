import { TUTOR_CHARACTER_INFO, TUTOR_CHARACTERS } from "@mon-prof/db/constants";
import { connection } from "next/server";
import { z } from "zod";
import { sessionForApi } from "@/server/auth/current";
import { getDb } from "@/server/db";
import { loadSettings } from "@/server/settings";
import { AzureTtsSession, azureConfigFromEnv } from "@/server/voice/azure-tts";

/**
 * Courte présentation d'un prof, pour que l'enfant choisisse en écoutant (docs/voix-avatar.md).
 * Chaque prof dit son nom ; aucun accord à faire.
 */
function presentation(name: string): string {
  return `Salut ! Moi, c'est ${name}. Je serai ton prof. On va apprendre ensemble, une petite étape à la fois.`;
}

/** Cache en mémoire : la même phrase ne consomme le quota Azure qu'une fois par voix. */
const store = globalThis as typeof globalThis & { __monProfPresentation?: Map<string, Buffer> };
const cache = (store.__monProfPresentation ??= new Map());

const querySchema = z.object({ prof: z.enum(TUTOR_CHARACTERS) });

export async function GET(request: Request): Promise<Response> {
  await connection();
  if ((await sessionForApi()) === null) {
    return Response.json({ error: "Connexion requise." }, { status: 401 });
  }
  const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) {
    return Response.json({ error: "Prof inconnu." }, { status: 400 });
  }
  const info = TUTOR_CHARACTER_INFO[query.data.prof];
  const { voice } = await loadSettings(getDb());
  const voiceName = voice[info.avatar];
  const text = presentation(info.name);
  const key = `${voiceName}|${voice.ratePercent}|${text}`;
  let audio = cache.get(key);
  if (audio === undefined) {
    let session: AzureTtsSession | null = null;
    try {
      session = new AzureTtsSession(azureConfigFromEnv());
      audio = (await session.synthesize(text, voiceName, voice.ratePercent)).audio;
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
