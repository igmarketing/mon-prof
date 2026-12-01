import { z } from "zod";
import { phrasesFromHint } from "@/lib/speech/phrases";
import { sessionForApi } from "@/server/auth/current";
import { getDb } from "@/server/db";
import { loadSettings, SPEECH_ENGINES, type SpeechEngine } from "@/server/settings";
import { recognizeWithAzure } from "@/server/voice/azure-stt";
import { azureConfigFromEnv } from "@/server/voice/azure-tts";
import { speechServiceUrl } from "@/server/voice/speech-service";

/** WAV 16 kHz mono 16 bits : 32 Ko par seconde, 30 secondes maximum. */
const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
const MAX_HINT_CHARS = 500;

const whisperResponseSchema = z.object({
  text: z.string(),
  audio_seconds: z.number(),
  processing_ms: z.number(),
  model: z.string(),
});

export interface EngineResult {
  engine: SpeechEngine;
  ok: boolean;
  text: string;
  /** Délai vu par le serveur web (envoi → texte). */
  ms: number;
  detail: string;
}

async function runWhisper(wav: Blob, hint: string, model: string | null): Promise<EngineResult> {
  const started = performance.now();
  const form = new FormData();
  form.set("audio", wav, "parole.wav");
  if (hint !== "") {
    form.set("hint", hint);
  }
  if (model !== null) {
    form.set("model", model);
  }
  try {
    const response = await fetch(`${speechServiceUrl()}/transcribe`, {
      method: "POST",
      body: form,
      // Premier usage d'un autre modèle : le service doit le charger (jusqu'à une minute).
      signal: AbortSignal.timeout(90_000),
    });
    if (!response.ok) {
      throw new Error(`erreur ${response.status}`);
    }
    const data = whisperResponseSchema.parse(await response.json());
    return {
      engine: "whisper",
      ok: true,
      text: data.text,
      ms: Math.round(performance.now() - started),
      detail: `Whisper ${data.model}`,
    };
  } catch (error) {
    return {
      engine: "whisper",
      ok: false,
      text: "",
      ms: Math.round(performance.now() - started),
      detail: `Whisper indisponible (${error instanceof Error ? error.message : String(error)})`,
    };
  }
}

async function runAzure(wav: Blob, hint: string): Promise<EngineResult> {
  const started = performance.now();
  try {
    const result = await recognizeWithAzure(
      azureConfigFromEnv(),
      Buffer.from(await wav.arrayBuffer()),
      phrasesFromHint(hint),
    );
    return {
      engine: "azure",
      ok: true,
      text: result.text,
      ms: Math.round(performance.now() - started),
      detail: "Azure fr-CA",
    };
  } catch (error) {
    return {
      engine: "azure",
      ok: false,
      text: "",
      ms: Math.round(performance.now() - started),
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Reconnaissance de la parole de l'enfant (WAV 16 kHz mono). Le moteur vient
 * des réglages ; en mode comparaison, les deux moteurs tournent en parallèle
 * et le texte du moteur choisi est utilisé. Champ `engine` facultatif : forcer
 * un moteur (le navigateur demande Whisper quand Azure en direct a échoué).
 * Rien n'est conservé.
 */
export async function POST(request: Request): Promise<Response> {
  if ((await sessionForApi()) === null) {
    return Response.json({ error: "Connexion requise." }, { status: 401 });
  }
  const form = await request.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob) || audio.size <= 44 || audio.size > MAX_AUDIO_BYTES) {
    return Response.json({ error: "Audio manquant ou trop long." }, { status: 400 });
  }
  const rawHint = form?.get("hint");
  const hint = typeof rawHint === "string" ? rawHint.slice(0, MAX_HINT_CHARS) : "";
  const forced = z.enum(SPEECH_ENGINES).safeParse(form?.get("engine"));

  const { speech } = await loadSettings(getDb());
  const preferred: SpeechEngine = forced.success ? forced.data : speech.engine;
  const engines: SpeechEngine[] = forced.success
    ? [forced.data]
    : speech.compare
      ? ["whisper", "azure"]
      : [speech.engine];
  const results = await Promise.all(
    engines.map((engine) =>
      engine === "whisper" ? runWhisper(audio, hint, speech.whisperModel) : runAzure(audio, hint),
    ),
  );
  let primary = results.find((r) => r.engine === preferred) ?? results[0];
  // Azure refuse (quota F0 atteint, une seule requête à la fois) : Whisper prend le relais.
  if (primary !== undefined && !primary.ok && primary.engine === "azure") {
    const fallback =
      results.find((r) => r.engine === "whisper") ??
      (await runWhisper(audio, hint, speech.whisperModel));
    if (!results.includes(fallback)) {
      results.push(fallback);
    }
    if (fallback.ok) {
      primary = fallback;
    }
  }
  if (primary === undefined || !primary.ok) {
    return Response.json(
      { error: primary?.detail ?? "Reconnaissance vocale impossible.", results },
      { status: 502 },
    );
  }
  return Response.json({
    text: primary.text,
    engine: primary.engine,
    audioSeconds: Math.max(0, (audio.size - 44) / 32_000),
    results,
  });
}
