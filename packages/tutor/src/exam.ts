import { familyForObjective, generateExercise } from "@mon-prof/exercises";
import { moveToStep } from "./plan";
import { exerciseEventOf, practiceFor, recommendedLevel, snapshotOf } from "./practice";
import type { ExerciseSnapshot, SessionState } from "./state";
import type { ToolEnv, ToolEvent } from "./tools";

/**
 * Mini-examens (phase 4, étape 6 ; choix du parent, 1er décembre 2026) : 5 questions générées et
 * corrigées par le code, sans chronomètre ; une seule chance par question et pas d'indice ; la
 * réponse (« ✓ Juste ! » ou « Noté, on la revoit à la fin ») tout de suite. Le code passe seul à
 * la question suivante. À la fin, l'enfant entend ses réussites, jamais une note ; une étoile
 * pour l'avoir fait jusqu'au bout (il prend la place du défi éclair) ; le prof reprend une
 * question manquée avec l'échelle d'indices. Le parent voit le détail par notion.
 */

export const MINI_EXAM_QUESTIONS = 5;

export type MiniExamQuestion = SessionState["miniExam"] extends infer M
  ? M extends { questions: (infer Q)[] }
    ? Q
    : never
  : never;

/** Titre court d'une notion (famille d'exercices, sans les précisions entre parenthèses). */
export function notionTitle(objectif: string): string {
  return (familyForObjective(objectif)?.titre ?? objectif).replace(/\s*\(.*\)$/, "");
}

/** Les objectifs à tour de rôle, au niveau conseillé de chacun. */
export function planQuestions(state: SessionState, objectifs: readonly string[], total = MINI_EXAM_QUESTIONS): MiniExamQuestion[] {
  return Array.from({ length: total }, (_, i) => {
    const objectif = objectifs[i % objectifs.length] ?? "";
    return { objectif, niveau: recommendedLevel(state, objectif), exerciseId: null, resultat: null };
  });
}

/** Génère la question en cours du mini-examen, l'enregistre et la met au tableau. */
async function askQuestion(state: SessionState, env: ToolEnv): Promise<{ state: SessionState; event: ToolEvent } | null> {
  const exam = state.miniExam;
  if (exam === null) return null;
  const question = exam.questions[exam.index];
  if (question === undefined) return null;
  const graine = env.newSeed();
  const exercise = generateExercise({ objectif: question.objectif, niveau: question.niveau, graine, theme: null, francais: env.francais ?? null });
  if (exercise === null) return null;
  const id = await env.store.saveExercise({
    objectif: exercise.objectif,
    famille: exercise.famille,
    niveau: question.niveau,
    graine,
    theme: null,
    enonce: exercise.enonce,
    reponseTexte: exercise.reponseTexte,
  });
  const snapshot: ExerciseSnapshot = { ...snapshotOf(id, exercise, null, env.now), examen: true };
  const questions = exam.questions.map((q, i) => (i === exam.index ? { ...q, exerciseId: id } : q));
  const numero = { numero: exam.index + 1, total: exam.questions.length };
  return {
    // Le tableau montre la question : le visuel d'avant s'en va (comme à l'écran).
    state: { ...state, exercise: snapshot, miniExam: { ...exam, questions }, tableau: null },
    event: exerciseEventOf(snapshot, numero),
  };
}

/** Lance un mini-examen : notions demandées, sinon celles de l'examen qui approche, sinon la notion en cours. */
export async function startMiniExam(
  state: SessionState,
  env: ToolEnv,
  requested: readonly string[] | undefined,
): Promise<{ ok: true; state: SessionState; event: ToolEvent } | { ok: false; erreur: string }> {
  if (state.miniExam !== null && !state.miniExam.fini) return { ok: false, erreur: "Un mini-examen est déjà en cours." };
  const fromExam = requested === undefined && env.examen !== undefined && env.examen !== null && env.examen.objectifs.length > 0;
  const candidates = requested ?? (fromExam ? (env.examen?.objectifs ?? []) : (state.focus?.objectifs ?? []));
  const objectifs = [...new Set(candidates)].filter((id) => practiceFor(env.catalog, id, env.francais ?? null) !== null).slice(0, MINI_EXAM_QUESTIONS);
  if (objectifs.length === 0) {
    return {
      ok: false,
      erreur:
        "Aucune de ces notions n'a d'exercices générés par le code. Choisis des objectifs de la liste « Exercices offerts » (paramètre objectifs).",
    };
  }
  // Il prend la place du défi éclair : on passe à cette étape (le bonus viendra à la fin).
  let plan = state.plan;
  const first = objectifs[0] ?? "";
  if (plan.etape !== "bilan") {
    const moved = moveToStep(plan, "defi", env.now, { objectif: first, niveau: recommendedLevel(state, first) });
    if (moved.ok) plan = { ...moved.plan, defi: { objectif: first, niveau: recommendedLevel(state, first), reussites: 0, bonus: false } };
  }
  const started: SessionState = {
    ...state,
    plan,
    focus: { matiere: first.startsWith("fr.") ? "francais" : "mathematique", objectifs },
    miniExam: {
      objectifs,
      examId: fromExam ? (env.examen?.id ?? null) : null,
      questions: planQuestions(state, objectifs),
      index: 0,
      derniere: null,
      manquee: null,
      fini: false,
      annonce: false,
    },
  };
  const asked = await askQuestion(started, env);
  if (asked === null) return { ok: false, erreur: "Le code n'a pas pu préparer la première question." };
  return { ok: true, ...asked };
}

/**
 * Après une réponse à une question du mini-examen : la question suivante, ou la fin (résultats
 * enregistrés, étoile du défi, question manquée rouverte pour la reprendre avec les indices).
 */
export async function continueMiniExam(state: SessionState, env: ToolEnv): Promise<{ state: SessionState; events: ToolEvent[] }> {
  const exam = state.miniExam;
  if (exam === null || exam.fini) return { state, events: [] };
  if (state.exercise !== null && state.exercise.examen === true && !state.exercise.resolu) return { state, events: [] };
  if (exam.index < exam.questions.length) {
    const asked = await askQuestion(state, env);
    return asked === null ? { state, events: [] } : { state: asked.state, events: [asked.event] };
  }
  const results = exam.questions.map((q) => ({ objectif: q.objectif, niveau: q.niveau, juste: q.resultat === "juste" }));
  const successes = results.filter((r) => r.juste).length;
  await env.store.saveMiniExam?.({ objectifs: exam.objectifs, examId: exam.examId, results, successes, total: results.length });
  const plan = state.plan.defi !== null ? { ...state.plan, defi: { ...state.plan.defi, bonus: true } } : state.plan;
  const reopened: ExerciseSnapshot | null =
    exam.manquee === null ? null : { ...exam.manquee, examen: false, resolu: false, tentatives: 1 };
  return {
    state: {
      ...state,
      plan,
      exercise: reopened ?? state.exercise,
      ...(reopened !== null ? { tableau: null } : {}),
      miniExam: { ...exam, fini: true, annonce: true },
    },
    events: reopened === null ? [] : [exerciseEventOf(reopened, null)],
  };
}

/** Section « Mini-examen » de l'état du moment. */
export function renderMiniExam(state: SessionState): string[] {
  const exam = state.miniExam;
  if (exam === null) return [];
  const successes = exam.questions.filter((q) => q.resultat === "juste").length;
  const last = exam.derniere === null ? "" : ` Question ${exam.derniere.numero} : ${exam.derniere.juste ? "juste" : "pas juste (on la revoit à la fin)"}.`;
  if (!exam.fini) {
    return [
      "",
      "# Mini-examen en cours",
      "",
      `- Question ${Math.min(exam.index + 1, exam.questions.length)} sur ${exam.questions.length}.${last}`,
      "- Une seule chance par question et pas d'indice : encourage (« Noté ! Question suivante »), lis la consigne, ne donne aucune réponse. Le code passe tout seul à la question suivante.",
    ];
  }
  if (!exam.annonce) return [`- Mini-examen fait plus tôt dans la séance : ${successes} réussites.`];
  const byTitle = (juste: boolean) => [...new Set(exam.questions.filter((q) => (q.resultat === "juste") === juste).map((q) => notionTitle(q.objectif)))];
  const missed = byTitle(false);
  return [
    "",
    "# Mini-examen terminé",
    "",
    `- ${successes} réussite${successes > 1 ? "s" : ""}.${last} Réussi : ${byTitle(true).join(", ") || "rien encore"}.${missed.length > 0 ? ` À retravailler : ${missed.join(", ")}.` : ""}`,
    "- Dis-lui ses réussites (« 4 réussites ! »), jamais une note ni « sur 5 ». Fête l'effort : il a gagné une étoile pour l'avoir fait jusqu'au bout.",
    exam.manquee !== null
      ? "- Puis reprends avec lui la question manquée, rouverte au tableau, avec l'échelle d'indices."
      : "- Tout est réussi : célèbre, puis passe au bilan.",
  ];
}
