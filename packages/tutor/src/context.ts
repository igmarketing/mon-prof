import type { Objective } from "@mon-prof/curriculum";
import type { FrenchBank } from "@mon-prof/exercises";
import { daysBetween, formatDateFr, formatDaysFromNow, quebecTime, schoolYearOf } from "./calendar";
import { type ChildSheet, renderChildSheet } from "./child";
import { renderObjective } from "./objectives";
import { renderExercise, renderOfferedExercises } from "./practice";
import { escalationFor, type Matiere, type SessionState } from "./state";

/**
 * Contexte envoyé au modèle à chaque tour (couches 7 à 12 de docs/prof-personnalite.md),
 * du plus stable au plus changeant pour profiter du cache du modèle :
 *
 * 1. fiche de l'enfant (stable pour l'enfant) ;
 * 2. mémoire, où il en est (date, examens, progrès), notion en cours, plan (stables pour la séance) ;
 * 3. historique de la séance (s'allonge à la fin seulement) ;
 * 4. état du moment (change à chaque tour), juste avant le dernier message de l'enfant.
 */

/** Formes de message de l'API Responses utilisées par le prof (pas de rôle `system`). */
export type ContentPart =
  | { type: "input_text"; text: string }
  | { type: "input_image"; image_url: string; detail?: "auto" | "low" | "high" };

export type ModelInputItem =
  | { role: "user" | "developer"; content: string | ContentPart[] }
  | { role: "assistant"; content: string }
  | { type: "function_call"; call_id: string; name: string; arguments: string }
  | { type: "function_call_output"; call_id: string; output: string }
  | ({ type: "reasoning" } & Record<string, unknown>);

export interface HistoryMessage {
  role: "user" | "assistant";
  text: string;
}

export interface UpcomingExam {
  date: string;
  matiere: Matiere;
  description: string;
  objectifs: Objective[];
  notionsSansObjectif: string[];
}

export type LatestInput =
  | { kind: "start" }
  | { kind: "message"; text: string; image?: string | undefined };

export interface TurnContextInput {
  child: ChildSheet;
  /** Date du jour au Québec (AAAA-MM-JJ) et moment présent. */
  today: string;
  now: Date;
  sessionStartedAt: Date;
  state: SessionState;
  exams: UpcomingExam[];
  /** Objectifs de la notion en cours (état `focus`, résolus dans le catalogue). */
  focus: Objective[];
  /** Objectifs validés de l'année (pour la liste des exercices offerts). */
  catalog: readonly Objective[];
  /** Données de français validées de l'année (exercices de français offerts seulement si présentes). */
  francais?: FrenchBank | null;
  /** L'enfant vient de répondre à l'exercice en cours (vérifié par le code avant ce tour). */
  justAnswered: boolean;
  /** Faits de progrès calculés par le code (vide tant que les exercices n'existent pas). */
  progressFacts: string[];
  /** Souvenirs de la mémoire (Hindsight, phase 5). */
  memories: string[];
  history: HistoryMessage[];
  latest: LatestInput;
}

/** Nombre de messages de l'historique envoyés en entier. */
export const HISTORY_LIMIT = 30;

const MATIERE_LABEL: Record<Matiere, string> = { francais: "Français", mathematique: "Mathématique" };

function minutesBetween(from: Date, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / 60_000));
}

/** Section 2 : mémoire, où il en est, notion en cours, plan. */
export function renderSessionContext(input: TurnContextInput): string {
  const lines: string[] = [];

  lines.push("# Mémoire", "");
  if (input.memories.length === 0) {
    lines.push("Aucun souvenir pour l'instant. Ne fais pas semblant de te souvenir de séances passées.");
  } else {
    lines.push(...input.memories.map((m) => `- ${m}`));
  }

  lines.push("", "# Où il en est", "");
  lines.push(`- Date du jour : ${formatDateFr(input.today)} (année scolaire ${schoolYearOf(input.today)}).`);
  if (input.exams.length === 0) {
    lines.push("- Examens à venir : aucun d'annoncé.");
  } else {
    lines.push("- Examens à venir (priorité aux notions de l'examen le plus proche) :");
    for (const exam of input.exams) {
      const days = daysBetween(input.today, exam.date);
      lines.push(
        `  - ${MATIERE_LABEL[exam.matiere]}, ${formatDateFr(exam.date)} (${formatDaysFromNow(days)}) : « ${exam.description} »`,
      );
      for (const o of exam.objectifs) lines.push(`    ${renderObjective(o)}`);
      if (exam.notionsSansObjectif.length > 0) {
        lines.push(`    - Sans objectif du programme : ${exam.notionsSansObjectif.join(" ; ")}`);
      }
    }
  }
  if (input.progressFacts.length === 0) {
    lines.push("- Faits de progrès : aucun pour l'instant. Ne cite aucun progrès passé.");
  } else {
    lines.push("- Faits de progrès (les seuls que tu peux citer) :", ...input.progressFacts.map((f) => `  - ${f}`));
  }
  lines.push("- Révisions dues : aucune pour l'instant.", "- Devoirs et plan de travail : aucun de connu.");

  lines.push("", "# Notion en cours", "");
  if (input.focus.length === 0) {
    lines.push("Aucune pour l'instant : suis « Choisir quoi pratiquer ».");
  } else {
    lines.push(...input.focus.map(renderObjective));
  }

  const examObjectives = new Set(input.exams.flatMap((e) => e.objectifs.map((o) => o.id)));
  lines.push(...renderOfferedExercises(input.catalog, examObjectives, input.francais ?? null));

  lines.push(
    "",
    "# Plan de séance",
    "",
    `Pas de plan fixe : l'enfant choisit avec toi. Séance d'environ ${input.child.sessionMinutes} minutes.`,
  );
  return lines.join("\n");
}

/** Section 4 : état du moment, calculé par le code à chaque tour. */
export function renderMomentState(input: TurnContextInput): string {
  const { state, now } = input;
  const elapsed = minutesBetween(input.sessionStartedAt, now);
  const sinceBreak =
    state.moveBreaks.lastAt === null ? elapsed : minutesBetween(new Date(state.moveBreaks.lastAt), now);
  const breakDue = sinceBreak >= input.child.breakEveryMinutes;
  const lines = [
    "# État du moment",
    "",
    `- Heure : ${quebecTime(now)}. Séance commencée depuis ${elapsed} min (visée : ${input.child.sessionMinutes} min).`,
    state.moveBreaks.lastAt === null
      ? `- Pause bouge : aucune encore${breakDue ? " ; c'est le temps d'en proposer une." : "."}`
      : `- Dernière pause bouge : il y a ${sinceBreak} min${breakDue ? " ; c'est le temps d'en proposer une." : "."}`,
    `- Erreurs de suite : ${state.consecutiveErrors}. Réussites de suite : ${state.consecutiveSuccesses}.`,
    `- Détours depuis le début : ${state.detours.total}. S'il sort du sujet à ce tour-ci : ${escalationFor(
      state.detours.total + 1,
    )}`,
    state.recentPraise.length > 0
      ? `- Tes dernières formules d'encouragement : ${state.recentPraise.join(", ")}. Varie.`
      : "- Tes dernières formules d'encouragement : aucune.",
  ];
  if (elapsed >= input.child.sessionMinutes) {
    lines.push(
      "- La durée visée est atteinte : termine sur une réussite. Nomme un progrès réel, donne un avant-goût de la prochaine fois, puis appelle terminer_seance.",
    );
  }
  if (state.ended) {
    lines.push("- La séance est terminée. Si l'enfant parle encore, réponds brièvement et dis au revoir.");
  }
  lines.push(...renderExercise(state, input.justAnswered));
  return lines.join("\n");
}

/** Messages de la requête (le texte des consignes fixes va dans `instructions`). */
export function buildTurnInput(input: TurnContextInput): ModelInputItem[] {
  const items: ModelInputItem[] = [
    { role: "developer", content: renderChildSheet(input.child) },
    { role: "developer", content: renderSessionContext(input) },
  ];
  const history = input.history.slice(-HISTORY_LIMIT);
  const dropped = input.history.length - history.length;
  if (dropped > 0) {
    items.push({ role: "developer", content: `(${dropped} messages plus anciens de la séance ne sont pas montrés.)` });
  }
  for (const m of history) {
    items.push(m.role === "assistant" ? { role: "assistant", content: m.text } : { role: "user", content: m.text });
  }
  items.push({ role: "developer", content: renderMomentState(input) });
  if (input.latest.kind === "start") {
    items.push({
      role: "developer",
      content: "La séance commence. Fais l'accueil, puis demande à l'enfant ce qu'il veut pratiquer aujourd'hui.",
    });
  } else if (input.latest.image !== undefined) {
    items.push({
      role: "user",
      content: [
        { type: "input_text", text: input.latest.text },
        { type: "input_image", image_url: input.latest.image },
      ],
    });
  } else {
    items.push({ role: "user", content: input.latest.text });
  }
  return items;
}
