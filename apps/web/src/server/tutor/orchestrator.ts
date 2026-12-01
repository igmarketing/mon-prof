import type { Database } from "@mon-prof/db";
import {
  ageOn,
  buildTurnInput,
  type ChildSheet,
  executeTool,
  type ModelEvent,
  type ModelRequest,
  type PlacedCue,
  quebecDate,
  rememberPraise,
  resolveObjectives,
  runTutorTurn,
  type SessionState,
  SpokenTextStream,
  toolDefinitions,
} from "@mon-prof/tutor";
import type { SpokenSentence, TurnEvent, TurnMetrics } from "@/lib/speech/types";
import { ChatGptApiError } from "../chatgpt/errors";
import { type ChildProfile, getChild } from "../children/repository";
import { describeError } from "../prototype/errors";
import type { SynthesizedSpeech } from "../voice/azure-tts";
import { appendEvent, dbTutorStore, loadHistory, openSession, saveSessionState, upcomingExams } from "./repository";
import { catalogFor, gradeOf } from "./resources";

/**
 * Un tour de parole avec le vrai prof : contexte construit par le code (fiche, date,
 * examens, notion, état du moment), appel au modèle avec ses outils, voix phrase par phrase
 * et sauvegarde de la séance. Les données de l'enfant vont en base seulement : rien n'est
 * écrit dans les journaux (aucun console.*), les erreurs partent au navigateur.
 */

export interface TutorTurnRequest {
  childId: string;
  /** Séance à reprendre ; null = nouvelle séance. */
  sessionId: string | null;
  /** Début de séance : le prof fait l'accueil (pas de message de l'enfant). */
  start: boolean;
  text?: string | undefined;
  image?: string | undefined;
}

/** Voix du prof pour ce tour (Azure dans l'app ; absente dans les tests). */
export interface Speaker {
  voice: string;
  playbackRate: number;
  synthesize(text: string): Promise<SynthesizedSpeech>;
}

export interface TutorTurnDeps {
  db: Database;
  now: () => Date;
  instructions: string;
  /** Appel au modèle, déjà réglé (modèle, effort, mode rapide). */
  callModel: (request: ModelRequest) => AsyncIterable<ModelEvent>;
  /** Voix selon l'avatar du prof de l'enfant ; null = texte seulement. */
  speakerFor: (avatar: ChildProfile["tutorAvatar"]) => Speaker | null;
  model: { model: string; effort: string; serviceTier: string | null };
}

/** Phrases dites par le code quand le modèle ne peut pas répondre (jamais inventées par le modèle). */
export const FALLBACK_LINES = {
  empty: "Oups, je réfléchis encore. Tu peux me le redire ?",
  usageLimit: "Mon cerveau a besoin d'une petite pause. On se reprend un peu plus tard ?",
  failure: "Oups, j'ai eu un petit pépin. Tu peux me le redire ?",
} as const;

export function childSheetOf(child: ChildProfile, today: string): ChildSheet {
  return {
    firstName: child.firstName,
    sex: child.sex,
    ageYears: ageOn(child.birthDate, today),
    grade: gradeOf(child.schoolYear?.grade),
    tutorName: child.tutorName,
    tutorAvatar: child.tutorAvatar,
    adhd: child.adhd,
    sessionMinutes: child.sessionMinutes,
    breakEveryMinutes: child.breakEveryMinutes,
    repeatedGrades: child.repeatedGrades,
    helps: child.helps,
    discourages: child.discourages,
    interests: child.interests,
  };
}

export async function runTutorTurnForChild(
  request: TutorTurnRequest,
  deps: TutorTurnDeps,
  send: (event: TurnEvent) => void,
): Promise<void> {
  const t0 = performance.now();
  const { db } = deps;
  const child = await getChild(db, request.childId);
  if (child === null) {
    send({ type: "error", code: "child_not_found", message: "Profil introuvable." });
    return;
  }
  const now = deps.now();
  const today = quebecDate(now);
  const sheet = childSheetOf(child, today);
  const catalog = catalogFor(sheet.grade);
  const session = await openSession(db, child.id, request.sessionId);
  send({ type: "session", sessionId: session.id });

  const history = await loadHistory(db, session.id);
  const latest =
    request.start || request.text === undefined
      ? ({ kind: "start" } as const)
      : ({ kind: "message", text: request.text, image: request.image } as const);
  if (latest.kind === "message") {
    // La photo n'est pas gardée : seul le texte entre dans l'historique.
    await appendEvent(db, session.id, "enfant", latest.text, latest.image !== undefined ? { photo: true } : null);
  }

  const state = session.state;
  const focus =
    state.focus === null ? [] : resolveObjectives(catalog, state.focus.objectifs, state.focus.matiere).found;
  const input = buildTurnInput({
    child: sheet,
    today,
    now,
    sessionStartedAt: session.startedAt,
    state,
    exams: await upcomingExams(db, child.id, today, catalog),
    focus,
    progressFacts: [],
    memories: [],
    history,
    latest,
  });
  const modelRequest: ModelRequest = { instructions: deps.instructions, input, tools: toolDefinitions() };
  const store = dbTutorStore(db, child.id, session.id);
  const speaker = deps.speakerFor(child.tutorAvatar);

  // Voix : chaque phrase est synthétisée dès qu'elle est complète, envoyée dans l'ordre.
  let sentenceIndex = 0;
  let characters = 0;
  let firstTokenMs: number | null = null;
  let firstAudioMs: number | null = null;
  let emitChain: Promise<void> = Promise.resolve();
  const speak = (text: string, cues: PlacedCue[]) => {
    const index = sentenceIndex++;
    characters += text.length;
    if (speaker === null) {
      return;
    }
    const started = performance.now();
    const synthesis = speaker.synthesize(text);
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
          playbackRate: speaker.playbackRate,
          ttsMs: Math.round(performance.now() - started),
          cues,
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
  const sayLine = (line: string) => {
    send({ type: "delta", text: line });
    speak(line, []);
    return line;
  };

  send({ type: "status", phase: "thinking" });

  let spoken = "";
  let finalState: SessionState = state;
  let modelCalls = 0;
  let toolCalls = 0;
  let toolsRan = false;

  const attempt = async () => {
    const stream = new SpokenTextStream();
    const pushOut = (out: ReturnType<SpokenTextStream["push"]>) => {
      if (out.display !== "") {
        spoken += out.display;
        send({ type: "delta", text: out.display });
      }
      for (const s of out.sentences) speak(s.text, s.cues);
      for (const cue of out.looseCues) send({ type: "cue", cue });
    };
    for await (const out of runTutorTurn(modelRequest, state, {
      callModel: deps.callModel,
      executeTool: (name, args, current) => executeTool(name, args, current, { catalog, today, now, store }),
    })) {
      if (out.type === "text_delta") {
        if (firstTokenMs === null) firstTokenMs = Math.round(performance.now() - t0);
        pushOut(stream.push(out.delta));
      } else if (out.type === "tool") {
        toolsRan = true;
        send({ type: "tool", name: out.name, ok: out.ok, event: out.event });
        await appendEvent(db, session.id, "outil", null, { name: out.name, ok: out.ok, event: out.event });
      } else {
        finalState = out.state;
        modelCalls = out.rounds;
        toolCalls = out.toolCalls;
      }
    }
    pushOut(stream.flush());
  };

  let errorCode: string | null = null;
  try {
    try {
      await attempt();
    } catch (error) {
      // Coupure avant tout mot et tout outil : un seul nouvel essai (docs/ia-modeles.md).
      if (spoken !== "" || toolsRan || isUsageLimit(error) || isAbort(error)) throw error;
      await attempt();
    }
    if (spoken.trim() === "") {
      spoken = sayLine(FALLBACK_LINES.empty);
    }
  } catch (error) {
    const { code, message } = describeError(error);
    if (code === "aborted") {
      return;
    }
    errorCode = code;
    send({ type: "error", code, message });
    if (spoken.trim() === "") {
      spoken = sayLine(isUsageLimit(error) ? FALLBACK_LINES.usageLimit : FALLBACK_LINES.failure);
    }
  }
  const modelTotalMs = Math.round(performance.now() - t0);

  const text = spoken.replace(/\s+/g, " ").trim();
  await appendEvent(db, session.id, "prof", text, errorCode !== null ? { erreur: errorCode } : null);
  const nextState: SessionState = rememberPraise(
    { ...finalState, childTurns: finalState.childTurns + (latest.kind === "message" ? 1 : 0) },
    text,
  );
  await saveSessionState(db, session.id, nextState, deps.now());
  await emitChain;

  const metrics: TurnMetrics = {
    model: deps.model.model,
    effort: deps.model.effort,
    serviceTier: deps.model.serviceTier,
    voice: speaker?.voice ?? "",
    firstTokenMs,
    modelTotalMs,
    firstAudioMs,
    sentences: sentenceIndex,
    characters,
    modelCalls,
    toolCalls,
  };
  send({ type: "done", text, metrics });
}

function isUsageLimit(error: unknown): boolean {
  return error instanceof ChatGptApiError && error.code === "subscription_sharing_usage_limit_exceeded";
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}
