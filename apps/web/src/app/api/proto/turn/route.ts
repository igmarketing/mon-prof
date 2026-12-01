import { z } from "zod";
import type { SpokenSentence, TurnEvent } from "@/lib/speech/types";
import { fastTierOf, getModels } from "@/server/chatgpt/models-cache";
import { type ContentPart, type InputMessage, streamResponse } from "@/server/chatgpt/responses";
import { describeError } from "@/server/prototype/errors";
import { PROTOTYPE_INSTRUCTIONS } from "@/server/prototype/instructions";
import { sessionForApi } from "@/server/auth/current";
import { getDb } from "@/server/db";
import { loadSettings, resolveModel } from "@/server/settings";
import { AzureTtsSession, azureConfigFromEnv } from "@/server/voice/azure-tts";
import { SentenceSplitter } from "@/server/voice/sentence-splitter";
import { playbackRateFor } from "@/server/voice/ssml";

const MAX_IMAGE_CHARS = 8_000_000;

const bodySchema = z.object({
  avatar: z.enum(["femme", "homme"]),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string().trim().min(1).max(4000),
      }),
    )
    .min(1)
    .max(40),
  image: z
    .string()
    .max(MAX_IMAGE_CHARS)
    .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/)
    .optional(),
});

/**
 * Un tour de parole du prototype : le modèle répond en streaming, chaque phrase
 * est synthétisée par Azure dès qu'elle est complète, et tout part au navigateur en SSE.
 */
export async function POST(request: Request): Promise<Response> {
  if ((await sessionForApi()) === null) {
    return Response.json({ error: "Connexion requise." }, { status: 401 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Requête invalide." }, { status: 400 });
  }
  const body = parsed.data;
  const encoder = new TextEncoder();
  const abort = new AbortController();
  request.signal.addEventListener("abort", () => abort.abort());

  const stream = new ReadableStream<Uint8Array>({
    start: async (controller) => {
      let closed = false;
      const send = (event: TurnEvent) => {
        if (!closed) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        }
      };
      const t0 = performance.now();
      let tts: AzureTtsSession | null = null;

      try {
        const settings = await loadSettings(getDb());
        const models = await getModels();
        const model = resolveModel(settings, "conversation", models);
        if (model === null) {
          send({
            type: "error",
            code: "no_model",
            message: "Aucun modèle choisi. Choisis-en un dans les réglages.",
          });
          return;
        }
        const { effort, fast } = settings.tasks.conversation;
        // Mode rapide : seulement si le modèle offre un niveau « Fast ».
        const fastTier = fast ? fastTierOf(models.find((m) => m.slug === model)) : null;
        const voice = settings.voice[body.avatar];
        const rate = settings.voice.ratePercent;
        tts = new AzureTtsSession(azureConfigFromEnv());
        const session = tts;

        const input: InputMessage[] = body.messages.map((m, i) => {
          if (m.role === "assistant") {
            return { role: "assistant", content: m.text };
          }
          const isLast = i === body.messages.length - 1;
          if (isLast && body.image !== undefined) {
            const parts: ContentPart[] = [
              { type: "input_text", text: m.text },
              { type: "input_image", image_url: body.image },
            ];
            return { role: "user", content: parts };
          }
          return { role: "user", content: m.text };
        });

        send({ type: "status", phase: "thinking" });

        const splitter = new SentenceSplitter();
        let sentenceIndex = 0;
        let firstTokenMs: number | null = null;
        let firstAudioMs: number | null = null;
        let characters = 0;
        let fullText = "";
        // Les phrases sont synthétisées dans l'ordre et envoyées dans l'ordre.
        let emitChain: Promise<void> = Promise.resolve();

        const speak = (text: string) => {
          const index = sentenceIndex++;
          characters += text.length;
          const started = performance.now();
          const synthesis = session.synthesize(text, voice, rate);
          emitChain = emitChain.then(async () => {
            try {
              const result = await synthesis;
              const sentence: SpokenSentence = {
                index,
                text,
                audioBase64: result.audio.toString("base64"),
                mime: "audio/mpeg",
                visemes: result.visemes,
                words: result.words,
                durationMs: result.durationMs,
                playbackRate: playbackRateFor(voice, rate),
                ttsMs: Math.round(performance.now() - started),
              };
              if (firstAudioMs === null) {
                firstAudioMs = Math.round(performance.now() - t0);
                send({ type: "status", phase: "speaking" });
              }
              send({ type: "sentence", sentence });
            } catch (error) {
              send({ type: "error", code: "tts_failed", message: describeError(error).message });
            }
          });
        };

        for await (const event of streamResponse(
          {
            model,
            instructions: PROTOTYPE_INSTRUCTIONS,
            input,
            reasoning: { effort },
            ...(fastTier !== null ? { service_tier: fastTier.id } : {}),
          },
          { signal: abort.signal },
        )) {
          if (event.type !== "text_delta") {
            continue;
          }
          if (firstTokenMs === null) {
            firstTokenMs = Math.round(performance.now() - t0);
          }
          fullText += event.delta;
          send({ type: "delta", text: event.delta });
          for (const sentence of splitter.push(event.delta)) {
            speak(sentence);
          }
        }
        const modelTotalMs = Math.round(performance.now() - t0);
        for (const sentence of splitter.flush()) {
          speak(sentence);
        }
        await emitChain;

        send({
          type: "done",
          text: fullText.trim(),
          metrics: {
            model,
            effort,
            serviceTier: fastTier?.id ?? null,
            voice,
            firstTokenMs,
            modelTotalMs,
            firstAudioMs,
            sentences: sentenceIndex,
            characters,
          },
        });
      } catch (error) {
        const { code, message } = describeError(error);
        if (code !== "aborted") {
          send({ type: "error", code, message });
        }
      } finally {
        tts?.close();
        closed = true;
        try {
          controller.close();
        } catch {
          // Flux déjà fermé par le navigateur.
        }
      }
    },
    cancel: () => abort.abort(),
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
