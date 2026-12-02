/**
 * Scénarios d'essai du prof (docs/prof-personnalite.md) : chaque scénario est rejoué contre
 * le vrai modèle avec les vraies consignes et les vrais outils (enregistrés en mémoire, pas
 * en base). Le code vérifie les règles automatiques et les outils attendus ; `--ton` fait
 * noter le ton par le modèle (tâche « correction ») pour la relecture du parent.
 * Les enfants des scénarios sont fictifs.
 *
 *   pnpm tutor:eval
 *   pnpm tutor:eval --only pokemon,examen-annonce
 *   pnpm tutor:eval --ton            note du ton (grille)
 *   pnpm tutor:eval --voix           synthèse Azure : délai jusqu'à la première phrase prête
 *   pnpm tutor:eval --runs 3         chaque scénario 3 fois (médianes des délais)
 */
import { parseArgs } from "node:util";
import { frenchDataForGrade, loadCurriculum, objectivesForGrade, themesForCatalog } from "@mon-prof/curriculum";
import { familyForObjective, frenchFamilyReady } from "@mon-prof/exercises";
import {
  buildTurnInput,
  EVAL_CHILDREN,
  EVAL_SCENARIOS,
  EVAL_TODAY,
  type EvalScenario,
  executeTool,
  judgeScenario,
  loadInstructions,
  type OpeningInput,
  resolveObjectives,
  runTutorTurn,
  scenarioState,
  SpokenTextStream,
  TONE_RUBRIC,
  toolDefinitions,
  type TutorStore,
} from "@mon-prof/tutor";
import { ChatGptApiError } from "../src/server/chatgpt/errors";
import { fastTierOf } from "../src/server/chatgpt/models-cache";
import { listModels } from "../src/server/chatgpt/models";
import { streamResponse } from "../src/server/chatgpt/responses";
import { resolveModel } from "../src/server/settings";
import { chatgptTutorModel, type ModelChoice } from "../src/server/tutor/model";
import { AzureTtsSession, azureConfigFromEnv } from "../src/server/voice/azure-tts";
import { loadRootEnv } from "./load-env";
import { loadScriptSettings } from "./script-settings";

/** 16 h à Montréal, le jour des scénarios. */
const NOW = new Date(`${EVAL_TODAY}T21:00:00Z`);

interface RunResult {
  text: string;
  tools: string[];
  firstTokenMs: number | null;
  firstSentenceMs: number | null;
  firstAudioMs: number | null;
  totalMs: number;
  modelCalls: number;
}

function memoryStore(): TutorStore {
  let n = 0;
  return {
    saveExercise: async () => `essai-${++n}`,
    saveAlert: async () => {},
    saveObservation: async () => {},
    saveExam: async () => {},
    saveSchoolNote: async () => {},
  };
}

async function runScenario(
  s: EvalScenario,
  instructions: string,
  choice: ModelChoice,
  tts: { session: AzureTtsSession; voice: Record<"femme" | "homme", string>; rate: number } | null,
): Promise<RunResult> {
  const child = EVAL_CHILDREN[s.enfant];
  const curriculum = loadCurriculum();
  const catalog = objectivesForGrade(curriculum, child.grade ?? "4e");
  const francais = frenchDataForGrade(curriculum, child.grade ?? "4e");
  const state = scenarioState(s, NOW);
  const focus = state.focus === null ? [] : resolveObjectives(catalog, state.focus.objectifs, state.focus.matiere).found;
  // Ouverture guidée : thèmes de l'année, ce qu'il a dit de l'école, propositions du jour.
  const offered = new Set(
    catalog
      .filter((o) => {
        const family = familyForObjective(o.id);
        return family !== null && frenchFamilyReady(family, francais);
      })
      .map((o) => o.id),
  );
  const ouverture: OpeningInput = {
    today: EVAL_TODAY,
    themes: themesForCatalog(catalog),
    offered,
    exams: [],
    notes: s.ecole ?? [],
    insights: { difficiles: [], reussis: [] },
    recent: [],
    revisions: s.revisions ?? [],
    titleOf: (o) => (familyForObjective(o)?.titre ?? o).replace(/\s*\(.*\)$/, ""),
  };
  const input = buildTurnInput({
    child,
    today: EVAL_TODAY,
    now: NOW,
    sessionStartedAt: new Date(NOW.getTime() - s.minutes * 60_000),
    state,
    exams: [],
    focus,
    catalog,
    francais,
    justAnswered: s.justAnswered ?? false,
    progressFacts: s.progressFacts ?? [],
    revisions: s.revisions ?? [],
    memories: s.memories ?? [],
    history: s.history,
    latest: s.latest,
    ouverture,
    ouvertureTour: s.ouvertureTour ?? { bouton: null, voiceAnswerTo: null },
  });
  const store = memoryStore();
  const t0 = performance.now();
  const stream = new SpokenTextStream();
  const result: RunResult = {
    text: "",
    tools: [],
    firstTokenMs: null,
    firstSentenceMs: null,
    firstAudioMs: null,
    totalMs: 0,
    modelCalls: 0,
  };
  let firstAudio: Promise<void> | null = null;
  const onSentence = (text: string) => {
    if (result.firstSentenceMs !== null) return;
    result.firstSentenceMs = performance.now() - t0;
    if (tts !== null) {
      firstAudio = tts.session.synthesize(text, tts.voice[child.tutorAvatar], tts.rate).then(() => {
        result.firstAudioMs = performance.now() - t0;
      });
    }
  };
  for await (const out of runTutorTurn(
    { instructions, input, tools: toolDefinitions() },
    state,
    {
      callModel: chatgptTutorModel(choice),
      executeTool: (name, args, current) =>
        executeTool(name, args, current, {
          catalog,
          today: EVAL_TODAY,
          now: NOW,
          store,
          child: { prenom: child.firstName, fille: child.sex === "female" },
          newSeed: () => 12345,
          francais,
          ouverture,
        }),
    },
  )) {
    if (out.type === "text_delta") {
      result.firstTokenMs ??= performance.now() - t0;
      result.text += out.delta;
      for (const sentence of stream.push(out.delta).sentences) onSentence(sentence.text);
    } else if (out.type === "tool") {
      result.tools.push(out.ok ? out.name : `${out.name} (refusé : ${out.event.kind === "refus" ? out.event.erreur : ""})`);
    } else {
      result.modelCalls = out.rounds;
    }
  }
  for (const sentence of stream.flush().sentences) onSentence(sentence.text);
  result.totalMs = performance.now() - t0;
  if (firstAudio !== null) await firstAudio;
  return result;
}

async function gradeTone(s: EvalScenario, text: string, choice: ModelChoice): Promise<string> {
  const transcript = [
    ...s.history.map((m) => `${m.role === "user" ? "Enfant" : "Prof"} : ${m.text}`),
    s.latest.kind === "start" ? "(début de la séance)" : `Enfant : ${s.latest.text}`,
    `Prof : ${text}`,
  ].join("\n");
  let answer = "";
  for await (const event of streamResponse({
    model: choice.model,
    instructions: TONE_RUBRIC,
    input: [
      { role: "developer", content: `Scénario : ${s.titre}. Comportement attendu : ${s.attendu}` },
      { role: "user", content: transcript },
    ],
    reasoning: { effort: choice.effort },
  })) {
    if (event.type === "text_delta") answer += event.delta;
  }
  const json = /\{[\s\S]*\}/.exec(answer)?.[0];
  if (json === undefined) return `(note illisible : ${answer.trim().slice(0, 120)})`;
  try {
    const n = JSON.parse(json) as Record<string, unknown>;
    const scores = ["chaleur", "cap", "sincerite", "clarte", "attendu"].map((k) => `${k} ${String(n[k] ?? "?")}`);
    return `${scores.join(", ")} — ${String(n.commentaire ?? "")}`;
  } catch {
    return `(note illisible : ${json.slice(0, 120)})`;
  }
}

const seconds = (ms: number | null) => (ms === null ? "—" : `${(ms / 1000).toFixed(2).replace(".", ",")} s`);

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

async function main(): Promise<void> {
  loadRootEnv();
  const { values } = parseArgs({
    options: {
      only: { type: "string" },
      ton: { type: "boolean", default: false },
      voix: { type: "boolean", default: false },
      runs: { type: "string", default: "1" },
    },
  });
  const settings = await loadScriptSettings();
  const models = await listModels();
  const model = resolveModel(settings, "conversation", models);
  if (model === null) throw new Error("Aucun modèle pour la tâche « conversation ».");
  const { effort, fast } = settings.tasks.conversation;
  const tier = fast ? fastTierOf(models.find((m) => m.slug === model)) : null;
  const choice: ModelChoice = { model, effort, serviceTier: tier?.id ?? null };
  const correctionModel = resolveModel(settings, "correction", models) ?? model;
  const graderChoice: ModelChoice = { model: correctionModel, effort: settings.tasks.correction.effort, serviceTier: null };

  const wanted = values.only?.split(",").map((x) => x.trim());
  const scenarios = wanted === undefined ? EVAL_SCENARIOS : EVAL_SCENARIOS.filter((s) => wanted.includes(s.id));
  if (scenarios.length === 0) throw new Error(`Aucun scénario : ${values.only ?? ""}`);
  const runs = Math.max(1, Math.min(10, Number(values.runs) || 1));
  const instructions = loadInstructions();
  const tts = values.voix
    ? { session: new AzureTtsSession(azureConfigFromEnv()), voice: settings.voice, rate: settings.voice.ratePercent }
    : null;

  console.log(
    `Modèle ${model}, effort ${effort}${choice.serviceTier !== null ? `, mode rapide (${choice.serviceTier})` : ""}` +
      ` · consignes : ${instructions.length} caractères · ${scenarios.length} scénario(s) × ${runs}\n`,
  );
  let passed = 0;
  let total = 0;
  const firstTokens: number[] = [];
  const firstSentences: number[] = [];
  const firstAudios: number[] = [];
  try {
    for (const s of scenarios) {
      for (let run = 0; run < runs; run++) {
        const result = await runScenario(s, instructions, choice, tts);
        const verdict = judgeScenario(s, { text: result.text, tools: result.tools.map((t) => t.split(" ")[0] ?? t) });
        total += 1;
        if (verdict.passed) passed += 1;
        if (result.firstTokenMs !== null) firstTokens.push(result.firstTokenMs);
        if (result.firstSentenceMs !== null) firstSentences.push(result.firstSentenceMs);
        if (result.firstAudioMs !== null) firstAudios.push(result.firstAudioMs);
        console.log(`${verdict.passed ? "✓" : "✗"} ${s.id}${runs > 1 ? ` (${run + 1})` : ""} — ${s.titre}`);
        console.log(`  Prof : ${result.text.trim() || "(rien)"}`);
        console.log(`  Outils : ${result.tools.join(", ") || "aucun"} · appels au modèle : ${result.modelCalls}`);
        console.log(
          `  Premier mot ${seconds(result.firstTokenMs)} · première phrase ${seconds(result.firstSentenceMs)}` +
            (tts !== null ? ` · première phrase prête (voix) ${seconds(result.firstAudioMs)}` : "") +
            ` · total ${seconds(result.totalMs)}`,
        );
        for (const p of verdict.problems) console.log(`  ! ${p}`);
        if (values.ton && run === 0) console.log(`  Ton : ${await gradeTone(s, result.text, graderChoice)}`);
        console.log("");
      }
    }
  } finally {
    tts?.session.close();
  }
  console.log(`${passed}/${total} scénarios conformes aux règles automatiques.`);
  console.log(
    `Médianes : premier mot ${seconds(median(firstTokens))} · première phrase ${seconds(median(firstSentences))}` +
      (tts !== null ? ` · première phrase prête (voix) ${seconds(median(firstAudios))}` : ""),
  );
  if (passed < total) process.exitCode = 1;
}

main().catch((error: unknown) => {
  if (error instanceof ChatGptApiError) {
    console.error(`\nErreur de l'API (${error.status ?? "flux"}) : ${error.code} — ${error.message}`);
  } else {
    console.error(`\nÉchec : ${error instanceof Error ? error.message : String(error)}`);
  }
  process.exitCode = 1;
});
