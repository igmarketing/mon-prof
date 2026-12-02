import type { AnswerChannel, Database } from "@mon-prof/db";
import { familyForObjective, frenchFamilyReady, newSeed } from "@mon-prof/exercises";
import {
  ageOn,
  applyAnswer,
  applyChoiceClick,
  asksForBreak,
  breakSettingsOf,
  buildTurnInput,
  type ChildSheet,
  computeProgressFacts,
  continueMiniExam,
  daysBetween,
  dueReviews,
  executeTool,
  greetingLine,
  type Humeur,
  learnerInsights,
  looksLikeAnswer,
  MAX_FACTS,
  masteryProgressFacts,
  noteChildMessage,
  type OpeningInput,
  pendingOpeningQuestion,
  PLAN_INFO,
  planSteps,
  practiceWeek,
  starsOf,
  warmupObjectives,
  type ModelEvent,
  type ModelRequest,
  type PlacedCue,
  quebecDate,
  rememberPraise,
  resolveObjectives,
  runTutorTurn,
  type SessionMemory,
  type SessionState,
  settleOpeningAfterTurn,
  SpokenTextStream,
  type ToolEnv,
  toolDefinitions,
  warmupFromMastery,
  withNotionMemories,
} from "@mon-prof/tutor";
import type { PlanView, SpokenSentence, TurnEvent, TurnMetrics } from "@/lib/speech/types";
import { ChatGptApiError } from "../chatgpt/errors";
import { type ChildProfile, getChild } from "../children/repository";
import type { MemoryChild } from "../memory/service";
import { describeError } from "../prototype/errors";
import type { SynthesizedSpeech } from "../voice/azure-tts";
import {
  appendEvent,
  dbTutorStore,
  hasPreviousSession,
  loadHistory,
  openSession,
  progressData,
  readSessionMemory,
  recentSessions,
  recordAttempt,
  saveSessionState,
  schoolNotesFor,
  upcomingExams,
  writeSessionMemory,
} from "./repository";
import { masteryEntries, rebuildMastery, refreshMastery } from "./mastery";
import { catalogFor, frenchFor, gradeOf, themesFor } from "./resources";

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
  /** Réponse au pavé (ou aux boutons) pour l'exercice en cours. */
  answer?: { exerciseId: string; value: string } | undefined;
  /** Par où le message est arrivé (micro ou clavier). */
  via?: "voix" | "ecrit" | undefined;
  /** Météo de l'humeur touchée à l'accueil (phase 4, étape 5). */
  humeur?: Humeur | undefined;
  /** Bouton touché au tableau (ouverture guidée ou question du prof), avec son libellé dans `text`. */
  choix?: { id: string; option: string } | undefined;
}

/**
 * Ce que le tableau montre du plan de séance (étapes, étoiles, semaine, humeur). Sans pauses bouge
 * (réglage du parent), l'étape « Pause bouge » n'est pas montrée.
 */
export function planViewOf(state: SessionState, today: string, starDays: readonly string[], moveBreaks = true): PlanView {
  const stars = starsOf(state.plan);
  return {
    etapes: planSteps(moveBreaks).map((id) => ({
      id,
      titre: PLAN_INFO[id].titre,
      icone: PLAN_INFO[id].icone,
      faite: state.plan.faites.includes(id),
      courante: state.plan.etape === id,
    })),
    etoiles: stars,
    humeur: state.humeur,
    semaine: practiceWeek(today, new Set([...starDays, ...(stars > 0 ? [today] : [])])),
  };
}

/**
 * Mémoire narrative (Hindsight, phase 5) vue par le tour : `ChildMemory` dans l'app, une fausse
 * mémoire dans les tests.
 */
export interface TurnMemory {
  startSession(child: MemoryChild, timeoutMs?: number): Promise<SessionMemory>;
  ensureBanks(child: MemoryChild): Promise<void>;
  recallNotion(child: MemoryChild, titre: string): Promise<string[]>;
  recall(child: MemoryChild, question: string): Promise<string[]>;
  retainSession(sessionId: string): Promise<boolean>;
  sweep(now: Date, childId?: string): Promise<number>;
}

/** Lecture de la mémoire au début d'une séance : jamais plus longue que ça. */
export const MEMORY_START_TIMEOUT_MS = 1_500;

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
  /** Graine des exercices (fixe dans les tests). */
  newSeed?: () => number;
  /** Mémoire narrative ; absente ou null = le prof travaille sans souvenirs. */
  memory?: TurnMemory | null;
  /**
   * Travail qui continue après le tour (envoi à la mémoire, souvenirs sur la notion) : le flux
   * se ferme sans l'attendre. Les tests s'en servent pour l'attendre.
   */
  waitUntil?: (work: Promise<unknown>) => void;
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
    moveBreaks: child.moveBreaks,
    repeatedGrades: child.repeatedGrades,
    helps: child.helps,
    discourages: child.discourages,
    interests: child.interests,
  };
}

/** Une balise `<etape/>` dans le texte du prof (voir `parseCue`). */
const STEP_TAG_IN_TEXT = /<\s*[ée]tape\s*\/?\s*>/iu;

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
  const francais = frenchFor(sheet.grade);
  const session = await openSession(db, child.id, request.sessionId);
  send({ type: "session", sessionId: session.id });
  const yearId = child.schoolYear?.id ?? null;
  const store = dbTutorStore(db, child.id, session.id, yearId);
  // Maîtrise (phase 5) : recalculée en entier au début d'une séance, elle se corrige toute seule.
  if (session.isNew && yearId !== null) await rebuildMastery(db, child.id, yearId);

  // Mémoire narrative : les modèles mentaux sont lus une fois, au premier tour de la séance.
  const background = (work: Promise<unknown>) => {
    // Erreurs ignorées (rien dans les journaux) : la mémoire n'empêche jamais une séance.
    deps.waitUntil?.(work.catch(() => undefined));
  };
  const memoryChild: MemoryChild = {
    id: child.id,
    firstName: child.firstName,
    sex: child.sex,
    tutorName: child.tutorName,
    schoolYear: child.schoolYear,
  };
  const memoryService = deps.memory ?? null;
  let memory: SessionMemory | null = session.memory;
  if (memoryService !== null && memory === null) {
    const read = memoryService.startSession(memoryChild, MEMORY_START_TIMEOUT_MS).catch(() => ({ notes: [], notions: [] }));
    if (request.start) {
      // Salutation dite par le code : la mémoire se lit pendant que l'enfant choisit sa météo.
      background(read.then((m) => writeSessionMemory(db, session.id, m)));
    } else {
      memory = await read;
      await writeSessionMemory(db, session.id, memory);
    }
    background(memoryService.ensureBanks(memoryChild));
    // Séances précédentes laissées en plan : envoyées à la mémoire maintenant.
    background(memoryService.sweep(now, child.id));
  }

  // Début de séance : la salutation vient du code, tout de suite, et le tableau demande la météo.
  // Le prof (le modèle) parle seulement après la météo : sa réponse n'arrive plus avant le choix
  // de l'enfant, et il n'y a plus deux réponses de suite (demande du parent, 2 décembre 2026).
  if (request.start) {
    const returning = await hasPreviousSession(db, child.id, session.id);
    const line = greetingLine(
      { prenom: child.firstName, tutorName: child.tutorName, tutorFemme: child.tutorAvatar === "femme" },
      !returning,
      today,
    );
    const { starDays } = await progressData(db, child.id, now);
    send({ type: "plan", plan: planViewOf(session.state, today, starDays, sheet.moveBreaks) });
    send({ type: "delta", text: line });
    const greeter = deps.speakerFor(child.tutorAvatar);
    let greetAudioMs: number | null = null;
    if (greeter !== null) {
      const started = performance.now();
      try {
        const result = await greeter.synthesize(line);
        greetAudioMs = Math.round(performance.now() - t0);
        send({ type: "status", phase: "speaking" });
        send({
          type: "sentence",
          sentence: {
            index: 0,
            text: line,
            audioBase64: result.audio.toString("base64"),
            mime: "audio/mpeg",
            visemes: result.visemes,
            words: result.words,
            durationMs: result.durationMs,
            playbackRate: greeter.playbackRate,
            ttsMs: Math.round(performance.now() - started),
            cues: [],
          },
        });
      } catch (error) {
        send({ type: "error", code: "tts_failed", message: describeError(error).message });
      }
    }
    await appendEvent(db, session.id, "prof", line);
    send({
      type: "done",
      text: line,
      metrics: {
        model: deps.model.model,
        effort: deps.model.effort,
        serviceTier: deps.model.serviceTier,
        voice: greeter?.voice ?? "",
        firstTokenMs: null,
        modelTotalMs: Math.round(performance.now() - t0),
        firstAudioMs: greetAudioMs,
        sentences: 1,
        characters: line.length,
        modelCalls: 0,
        toolCalls: 0,
      },
    });
    return;
  }
  let exams = await upcomingExams(db, child.id, today, catalog);
  // L'examen qui approche (7 jours ou moins) : notions par défaut d'un mini-examen.
  const soon = exams.find((e) => daysBetween(today, e.date) <= 7 && e.objectifs.length > 0);
  const toolEnv: ToolEnv = {
    catalog,
    today,
    now,
    store,
    child: { prenom: child.firstName, fille: child.sex === "female" },
    newSeed: deps.newSeed ?? newSeed,
    francais,
    sessionMinutes: sheet.sessionMinutes,
    examen: soon === undefined ? null : { id: soon.id ?? null, objectifs: soon.objectifs.map((o) => o.id) },
    memoire: memoryService === null ? null : { rappeler: (question) => memoryService.recall(memoryChild, question) },
  };

  const history = await loadHistory(db, session.id);
  const answerText = request.answer?.value.trim();
  const said = answerText ?? request.text;
  const latest =
    request.start || said === undefined
      ? ({ kind: "start" } as const)
      : ({ kind: "message", text: said, image: request.image } as const);
  // Pauses bouge : le code dit quand elles sont dues (réglage du parent) ; l'enfant peut en demander une.
  toolEnv.pauses = {
    settings: breakSettingsOf(sheet),
    sessionStartedAt: session.startedAt,
    demande: latest.kind === "message" && asksForBreak(latest.text),
  };
  if (latest.kind === "message") {
    // La photo n'est pas gardée : seul le texte entre dans l'historique.
    await appendEvent(db, session.id, "enfant", latest.text, latest.image !== undefined ? { photo: true } : null);
  }

  // Réponse à l'exercice en cours : vérifiée par le code avant d'appeler le modèle.
  let state = session.state;
  if (request.humeur !== undefined) state = { ...state, humeur: request.humeur };
  // Objectifs pour lesquels le code génère des exercices (réchauffement, propositions du jour).
  const offered = new Set(
    catalog
      .filter((o) => {
        const family = familyForObjective(o.id);
        return family !== null && frenchFamilyReady(family, francais);
      })
      .map((o) => o.id),
  );
  const themes = themesFor(sheet.grade);
  let notes = await schoolNotesFor(db, child.id, yearId);
  // Bouton touché au tableau : le code note la réponse (ouverture) ou dit au prof ce qu'il veut dire.
  let bouton: string | null = null;
  if (request.choix !== undefined) {
    const applied = await applyChoiceClick(state, request.choix.id, request.choix.option, { today, store, themes, offered, notes });
    if (applied !== null) {
      state = applied.state;
      bouton = applied.bouton;
      [exams, notes] = await Promise.all([upcomingExams(db, child.id, today, catalog), schoolNotesFor(db, child.id, yearId)]);
    }
  }
  const clicked = bouton !== null;
  // Un message de l'enfant répond aux boutons du tableau : ils s'en vont (ceux de l'ouverture reviennent au besoin).
  if (latest.kind === "message") state = { ...state, choix: null };
  let justAnswered = false;
  const padAnswer = request.answer !== undefined && state.exercise?.id === request.answer.exerciseId;
  // Orthographe (dictée, pluriel, conjugaison…) : une réponse dite à voix haute ne compte pas,
  // c'est la transcription qui l'écrirait. Seul le clavier compte.
  const spellingExercise = state.exercise?.saisie === "texte";
  // Manipulation (colorier, placer, construire, toucher) : seule la réponse du tableau compte.
  const boardOnly = state.exercise?.saisie === "manipuler";
  const spokenAnswer =
    !padAnswer &&
    !boardOnly &&
    !clicked &&
    request.humeur === undefined &&
    request.text !== undefined &&
    looksLikeAnswer(request.text) &&
    !(spellingExercise && request.via === "voix");
  if (latest.kind === "message" && (padAnswer || spokenAnswer)) {
    const applied = applyAnswer(state, latest.text, francais, now);
    if (applied !== null) {
      state = applied.state;
      justAnswered = true;
      const channel: AnswerChannel = padAnswer ? "pave" : (request.via ?? "ecrit");
      await recordAttempt(db, {
        exerciseId: applied.attempt.exerciseId,
        childId: child.id,
        answer: applied.attempt.reponse,
        correct: applied.attempt.correct,
        attemptNumber: applied.attempt.tentative,
        channel,
        // L'horloge du tour : la même qui décide d'« aujourd'hui » pour les faits et la maîtrise.
        createdAt: now,
      });
      if (yearId !== null) await refreshMastery(db, child.id, yearId, applied.attempt.objectif);
      // Pour la mémoire : le verdict du code et l'erreur reconnue (jamais la bonne réponse).
      await appendEvent(db, session.id, "outil", null, {
        name: "verification",
        ok: true,
        event: { kind: "verification", juste: applied.attempt.correct, remarque: applied.result.remarque },
      });
      send({
        type: "verification",
        exerciseId: applied.attempt.exerciseId,
        statut: applied.attempt.correct ? "juste" : "faux",
        lu: applied.result.lu,
        tentative: applied.attempt.tentative,
      });
      // Mini-examen : le code pose tout de suite la question suivante (ou termine et rouvre une question manquée).
      const continued = await continueMiniExam(state, toolEnv);
      state = continued.state;
      for (const event of continued.events) {
        send({ type: "tool", name: "lancer_mini_examen", ok: true, event });
        await appendEvent(db, session.id, "outil", null, { name: "lancer_mini_examen", ok: true, event });
      }
    }
  }

  // « Je sais pas » répétés : un signal de décrochage compté par le code.
  if (latest.kind === "message" && !justAnswered && !clicked && request.humeur === undefined) state = noteChildMessage(state, latest.text);
  // Ouverture guidée : un message libre répond à la question en cours (le code la règle après le tour).
  const voiceAnswerTo =
    latest.kind === "message" && !clicked && request.humeur === undefined && !justAnswered && !padAnswer
      ? pendingOpeningQuestion(session.state)
      : null;

  const focus =
    state.focus === null ? [] : resolveObjectives(catalog, state.focus.objectifs, state.focus.matiere).found;
  const progress = await progressData(db, child.id, now);
  send({ type: "plan", plan: planViewOf(state, today, progress.starDays, sheet.moveBreaks) });
  const titleOf = (objectif: string) => (familyForObjective(objectif)?.titre ?? objectif).replace(/\s*\(.*\)$/, "");
  // Révisions dues et réchauffement : la répétition espacée (FSRS), calculée par le code.
  const entries = yearId === null ? [] : await masteryEntries(db, child.id, yearId);
  const revisions = dueReviews(entries, now, offered).map((e) => ({ ...e, titre: titleOf(e.objectif) }));
  const warmup = warmupFromMastery(entries, now, offered, warmupObjectives(progress.attempts, today, offered));
  const progressFacts = [
    ...masteryProgressFacts(entries, today, titleOf),
    ...computeProgressFacts({
      today,
      attempts: progress.attempts,
      practiceDays: progress.practiceDays,
      streak: state.consecutiveSuccesses,
      titleOf,
    }),
  ].slice(0, MAX_FACTS);
  // Ce que le code sait pour guider l'enfant : thèmes de l'année, ce qu'il dit de l'école, ses
  // forces et ses difficultés, ses dernières séances, et les propositions du jour qui en viennent.
  const openingInput: OpeningInput = {
    today,
    themes,
    offered,
    exams,
    notes,
    insights: learnerInsights(progress.attempts, entries, now, titleOf),
    recent: await recentSessions(db, child.id, session.id),
    revisions,
    titleOf,
  };
  const input = buildTurnInput({
    child: sheet,
    today,
    now,
    sessionStartedAt: session.startedAt,
    state,
    exams,
    focus,
    catalog,
    francais,
    rechauffement: warmup.map((id) => ({ id, titre: titleOf(id) })),
    justAnswered,
    progressFacts,
    revisions,
    memories: memory?.notes ?? [],
    history,
    latest,
    ouverture: openingInput,
    ouvertureTour: { bouton, voiceAnswerTo },
  });
  const modelRequest: ModelRequest = { instructions: deps.instructions, input, tools: toolDefinitions() };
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
  /** Outils réussis de ce tour (l'ouverture avance selon ce que le prof a fait). */
  const calledTools = new Set<string>();

  const attempt = async () => {
    const stream = new SpokenTextStream();
    // Texte brut du tour (avec balises) : des `<etape/>` disent au tableau d'animer le visuel.
    let raw = "";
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
      executeTool: (name, args, current) =>
        executeTool(name, args, current, { ...toolEnv, rechauffement: warmup, ouverture: openingInput }),
    })) {
      if (out.type === "text_delta") {
        if (firstTokenMs === null) firstTokenMs = Math.round(performance.now() - t0);
        raw += out.delta;
        pushOut(stream.push(out.delta));
      } else if (out.type === "tool") {
        toolsRan = true;
        if (out.ok) calledTools.add(out.name);
        const event =
          out.event.kind === "visuel" ? { ...out.event, anime: out.event.etapes > 0 && STEP_TAG_IN_TEXT.test(raw) } : out.event;
        send({ type: "tool", name: out.name, ok: out.ok, event });
        await appendEvent(db, session.id, "outil", null, { name: out.name, ok: out.ok, event });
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
  // Ouverture guidée : les boutons de la question que le prof vient de poser arrivent au tableau.
  let afterState: SessionState = finalState;
  if (["proposer_exercice", "lancer_mini_examen"].some((t) => calledTools.has(t))) afterState = { ...afterState, choix: null };
  if (!afterState.ouverture.finie && errorCode === null) {
    const [examsAfter, notesAfter] = await Promise.all([upcomingExams(db, child.id, today, catalog), schoolNotesFor(db, child.id, yearId)]);
    const settled = settleOpeningAfterTurn(afterState, { ...openingInput, exams: examsAfter, notes: notesAfter }, { voiceAnswerTo, calledTools });
    afterState = settled.state;
    if (settled.event !== null) {
      send({ type: "tool", name: "ouverture", ok: true, event: settled.event });
      await appendEvent(db, session.id, "outil", null, { name: "ouverture", ok: true, event: settled.event });
    }
  }
  const nextState: SessionState = rememberPraise(
    {
      ...afterState,
      childTurns: afterState.childTurns + (latest.kind === "message" ? 1 : 0),
      // Les résultats du mini-examen ne s'annoncent qu'une fois.
      miniExam: afterState.miniExam?.annonce === true ? { ...afterState.miniExam, annonce: false } : afterState.miniExam,
    },
    text,
  );
  await saveSessionState(db, session.id, nextState, deps.now());
  send({ type: "plan", plan: planViewOf(nextState, today, progress.starDays, sheet.moveBreaks) });

  if (memoryService !== null) {
    // Séance terminée : elle part à la mémoire (Hindsight en extrait les faits en arrière-plan).
    if (nextState.ended && !session.state.ended) background(memoryService.retainSession(session.id));
    // Nouvelle notion : des souvenirs sur elle, prêts pour le prochain tour (sans faire attendre l'enfant).
    const objectifs = nextState.focus?.objectifs ?? [];
    const first = objectifs[0];
    const known = memory?.notions ?? [];
    if (first !== undefined && memory !== null && objectifs.some((o) => !known.includes(o))) {
      const titre = titleOf(first);
      background(
        (async () => {
          const found = await memoryService.recallNotion(memoryChild, titre).catch(() => []);
          const current = (await readSessionMemory(db, session.id)) ?? { notes: [], notions: [] };
          await writeSessionMemory(db, session.id, withNotionMemories(current, objectifs, titre, found));
        })(),
      );
    }
  }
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
