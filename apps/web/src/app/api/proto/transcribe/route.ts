import { z } from "zod";

const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

const speechResponseSchema = z.object({
  text: z.string(),
  language: z.string().optional(),
  audio_seconds: z.number(),
  processing_ms: z.number(),
  model: z.string(),
});

function speechServiceUrl(): string {
  return (process.env.SPEECH_URL ?? "http://127.0.0.1:8100").replace(/\/+$/, "");
}

/** Relaie l'audio de l'enfant au service `speech` (Whisper) et rend le texte reconnu. */
export async function POST(request: Request): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0 || audio.size > MAX_AUDIO_BYTES) {
    return Response.json({ error: "Audio manquant ou trop gros." }, { status: 400 });
  }

  const upstream = new FormData();
  upstream.set("audio", audio, "parole.webm");
  const started = performance.now();
  let response: Response;
  try {
    response = await fetch(`${speechServiceUrl()}/transcribe`, {
      method: "POST",
      body: upstream,
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return Response.json(
      { error: "Le service de reconnaissance vocale ne répond pas (services/speech)." },
      { status: 503 },
    );
  }
  if (!response.ok) {
    return Response.json(
      { error: `Reconnaissance vocale : erreur ${response.status}.` },
      { status: 502 },
    );
  }
  const parsed = speechResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    return Response.json({ error: "Réponse inattendue du service speech." }, { status: 502 });
  }
  return Response.json({
    text: parsed.data.text,
    audioSeconds: parsed.data.audio_seconds,
    whisperMs: Math.round(parsed.data.processing_ms),
    roundTripMs: Math.round(performance.now() - started),
    model: parsed.data.model,
  });
}
