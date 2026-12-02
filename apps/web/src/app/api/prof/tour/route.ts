import { HUMEURS } from "@mon-prof/tutor";
import { z } from "zod";
import type { TurnEvent } from "@/lib/speech/types";
import { sessionForApi } from "@/server/auth/current";
import { fastTierOf, getModels } from "@/server/chatgpt/models-cache";
import { getDb } from "@/server/db";
import { childMemoryFor } from "@/server/memory/connect";
import { describeError } from "@/server/prototype/errors";
import { loadSettings, resolveModel } from "@/server/settings";
import { chatgptTutorModel } from "@/server/tutor/model";
import { runTutorTurnForChild, type Speaker } from "@/server/tutor/orchestrator";
import { tutorInstructions } from "@/server/tutor/resources";
import { AzureTtsSession, azureConfigFromEnv } from "@/server/voice/azure-tts";
import { playbackRateFor } from "@/server/voice/ssml";

const MAX_IMAGE_CHARS = 8_000_000;

const bodySchema = z
  .object({
    childId: z.uuid(),
    sessionId: z.uuid().nullable(),
    start: z.boolean().default(false),
    text: z.string().trim().min(1).max(2000).optional(),
    image: z
      .string()
      .max(MAX_IMAGE_CHARS)
      .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/)
      .optional(),
    /** Réponse au pavé ou aux boutons de l'exercice en cours. */
    answer: z.object({ exerciseId: z.uuid(), value: z.string().trim().min(1).max(60) }).optional(),
    via: z.enum(["voix", "ecrit"]).optional(),
    /** Météo de l'humeur touchée à l'accueil (avec son texte). */
    humeur: z.enum(HUMEURS).optional(),
    /** Bouton touché au tableau (son libellé est dans `text`). */
    choix: z
      .object({ id: z.string().regex(/^choix-\d{1,6}$/), option: z.string().regex(/^o\d{1,2}$/) })
      .optional(),
  })
  .refine((b) => b.start || b.text !== undefined || b.answer !== undefined, {
    message: "Message, réponse ou début de séance attendu.",
  });

/**
 * Un tour de parole avec le prof (phase 4) : consignes en couches, contexte de l'enfant,
 * outils, voix phrase par phrase. Flux SSE comme le prototype de la phase 1.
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
      let tts: AzureTtsSession | null = null;
      try {
        const db = getDb();
        const settings = await loadSettings(db);
        const models = await getModels();
        const model = resolveModel(settings, "conversation", models);
        if (model === null) {
          send({ type: "error", code: "no_model", message: "Aucun modèle choisi. Choisis-en un dans les réglages." });
          return;
        }
        const { effort, fast } = settings.tasks.conversation;
        const fastTier = fast ? fastTierOf(models.find((m) => m.slug === model)) : null;
        const choice = { model, effort, serviceTier: fastTier?.id ?? null };
        const rate = settings.voice.ratePercent;

        await runTutorTurnForChild(
          {
            childId: body.childId,
            sessionId: body.sessionId,
            start: body.start,
            text: body.text,
            image: body.image,
            answer: body.answer,
            via: body.via,
            humeur: body.humeur,
            choix: body.choix,
          },
          {
            db,
            now: () => new Date(),
            instructions: tutorInstructions(),
            callModel: chatgptTutorModel(choice, abort.signal),
            speakerFor: (avatar): Speaker => {
              const voice = settings.voice[avatar];
              tts ??= new AzureTtsSession(azureConfigFromEnv());
              const session = tts;
              return {
                voice,
                playbackRate: playbackRateFor(voice, rate),
                synthesize: (text) => session.synthesize(text, voice, rate),
              };
            },
            model: choice,
            // Mémoire narrative (phase 5) ; son travail d'après-tour continue sans retenir le flux.
            memory: childMemoryFor(db),
            waitUntil: (work) => {
              void work;
            },
          },
          send,
        );
      } catch (error) {
        const { code, message } = describeError(error);
        if (code !== "aborted") {
          send({ type: "error", code, message });
        }
      } finally {
        (tts as AzureTtsSession | null)?.close();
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
