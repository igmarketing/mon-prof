import type { Objective } from "@mon-prof/curriculum";
import {
  type CheckResult,
  checkExercise,
  FAMILIES,
  familyForObjective,
  type FrenchBank,
  frenchFamilyReady,
  generateExercise,
  type ReadyExercise,
} from "@mon-prof/exercises";
import { describeManipulation, type VisualSpec } from "@mon-prof/visuals";
import { recordDefiSuccess } from "./plan";
import { type ExerciseSnapshot, normalizeText, type SessionState } from "./state";
import type { ToolEvent } from "./tools";

/**
 * Pratique (phase 4, étape 2) : le code génère l'exercice, vérifie chaque réponse et tient
 * les compteurs ; le prof reçoit le résultat. La bonne réponse ne lui est donnée qu'après
 * deux essais ratés, pour expliquer la solution (dernière marche de l'échelle d'indices).
 */

export type Level = 1 | 2 | 3;

/**
 * Essais ratés avant que le code donne la bonne réponse au prof (échelle d'indices complète,
 * choix du parent, phase 4, étape 5) : 1re erreur, une question ; 2e, un visuel ; 3e, la
 * première étape faite ensemble ; à la 4e, la solution expliquée.
 */
export const ATTEMPTS_BEFORE_ANSWER = 4;

/** Une réponse fausse donnée en moins de 4 secondes ressemble à une réponse au hasard. */
export const RAPID_ANSWER_MS = 4000;

/** Niveau conseillé : un cran plus bas après 2 erreurs de suite, un cran plus haut après 3 réussites. */
export function recommendedLevel(state: SessionState, objectif: string): Level {
  const last = state.levels[objectif] ?? 1;
  if (state.consecutiveErrors >= 2) return Math.max(1, last - 1) as Level;
  if (state.consecutiveSuccesses >= 3) return Math.min(3, last + 1) as Level;
  return last;
}

export function snapshotOf(id: string, exercise: ReadyExercise, theme: ExerciseSnapshot["theme"], now: Date | null = null): ExerciseSnapshot {
  return {
    id,
    objectif: exercise.objectif,
    famille: exercise.famille,
    niveau: exercise.niveau,
    graine: exercise.graine,
    theme,
    consigne: exercise.consigne,
    enonce: exercise.enonce,
    saisie: exercise.saisie,
    choix: exercise.reponse.kind === "choix" ? exercise.reponse.options : null,
    reponseTexte: exercise.reponseTexte,
    reponse: exercise.reponse,
    erreursConnues: exercise.erreursConnues,
    visuel: exercise.visuel,
    ...(exercise.aDire !== undefined ? { aDire: exercise.aDire } : {}),
    manipulation: exercise.manipulation,
    ...(exercise.premiereEtape !== null ? { premiereEtape: exercise.premiereEtape } : {}),
    ...(now !== null ? { montreA: now.toISOString() } : {}),
    aVisuel: exercise.visuel !== null,
    tentatives: 0,
    resolu: false,
    dernier: null,
  };
}

/** Ce que le tableau reçoit d'un exercice (jamais la réponse). */
export function exerciseEventOf(s: ExerciseSnapshot, examen: { numero: number; total: number } | null): ToolEvent {
  return {
    kind: "exercice",
    id: s.id,
    consigne: s.consigne,
    enonce: s.enonce,
    saisie: s.saisie,
    choix: s.choix,
    niveau: s.niveau,
    ecoute: s.aDire !== undefined,
    manipulation: s.manipulation ?? null,
    examen,
    francais: s.objectif.startsWith("fr."),
  };
}

/** Régénère l'exercice en cours à partir de sa graine (mêmes nombres, même réponse). */
export function regenerate(snapshot: ExerciseSnapshot, francais: FrenchBank | null = null): ReadyExercise | null {
  return generateExercise({
    objectif: snapshot.objectif,
    niveau: snapshot.niveau,
    graine: snapshot.graine,
    theme: snapshot.theme,
    francais,
  });
}

/** Réponse, erreurs connues et visuel de l'exercice en cours (régénérés pour un ancien exercice). */
function storedExercise(
  snapshot: ExerciseSnapshot,
  francais: FrenchBank | null,
): Pick<ReadyExercise, "reponse" | "erreursConnues" | "visuel"> | null {
  if (snapshot.reponse !== undefined) {
    return { reponse: snapshot.reponse, erreursConnues: snapshot.erreursConnues ?? [], visuel: snapshot.visuel ?? null };
  }
  return regenerate(snapshot, francais);
}

/** Visuel d'aide de l'exercice en cours. */
export function exerciseVisual(snapshot: ExerciseSnapshot, francais: FrenchBank | null = null): VisualSpec | null {
  return storedExercise(snapshot, francais)?.visuel ?? null;
}

/**
 * Un message écrit ou dit ressemble-t-il à une réponse ? Une question (« c'est quoi 1/4 ? »)
 * ou une longue phrase n'en est pas une, même si elle contient un nombre.
 */
export function looksLikeAnswer(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed === "" || trimmed.includes("?")) return false;
  return trimmed.split(/\s+/).length <= 10;
}

export interface AppliedAnswer {
  state: SessionState;
  result: CheckResult;
  /** Pour l'enregistrement de la tentative. */
  attempt: { exerciseId: string; objectif: string; reponse: string; correct: boolean; tentative: number };
}

/**
 * Vérifie une réponse à l'exercice en cours et met l'état à jour (essais, réussites et erreurs
 * de suite, niveau). Rend null s'il n'y a pas d'exercice, s'il est déjà réussi, ou si la
 * réponse est illisible (le message est alors traité comme un message ordinaire).
 */
export function applyAnswer(state: SessionState, raw: string, francais: FrenchBank | null = null, now: Date = new Date()): AppliedAnswer | null {
  const snapshot = state.exercise;
  if (snapshot === null || snapshot.resolu) return null;
  const exercise = storedExercise(snapshot, francais);
  if (exercise === null) return null;
  const result = checkExercise(exercise, raw);
  if (result.statut === "illisible") return null;
  const correct = result.statut === "juste";
  const tentative = snapshot.tentatives + 1;
  const rapid = !correct && snapshot.montreA !== undefined && now.getTime() - new Date(snapshot.montreA).getTime() < RAPID_ANSWER_MS;
  const dernier = { reponse: raw.trim().slice(0, 200), lu: result.lu, statut: correct ? ("juste" as const) : ("faux" as const), remarque: result.remarque };
  const attempt = { exerciseId: snapshot.id, objectif: snapshot.objectif, reponse: raw.trim().slice(0, 200), correct, tentative };
  if (snapshot.examen === true) {
    // Mini-examen : une seule chance, la question se ferme ; pas de niveau ni de signal de décrochage.
    const exam = state.miniExam;
    const closed: ExerciseSnapshot = { ...snapshot, tentatives: tentative, resolu: true, dernier };
    return {
      result,
      attempt,
      state: {
        ...state,
        consecutiveSuccesses: correct ? state.consecutiveSuccesses + 1 : state.consecutiveSuccesses,
        exercise: closed,
        miniExam:
          exam === null
            ? null
            : {
                ...exam,
                questions: exam.questions.map((q, i) => (i === exam.index ? { ...q, resultat: correct ? "juste" : "faux" } : q)),
                index: exam.index + 1,
                derniere: { numero: exam.index + 1, juste: correct },
                manquee: exam.manquee ?? (correct ? null : closed),
              },
      },
    };
  }
  return {
    result,
    attempt: { exerciseId: snapshot.id, objectif: snapshot.objectif, reponse: raw.trim().slice(0, 200), correct, tentative },
    state: {
      ...state,
      consecutiveErrors: correct ? 0 : state.consecutiveErrors + 1,
      consecutiveSuccesses: correct ? state.consecutiveSuccesses + 1 : 0,
      levels: { ...state.levels, [snapshot.objectif]: snapshot.niveau },
      // Une réussite efface les signaux de décrochage ; une réponse fausse éclair en ajoute un.
      signaux: correct ? { jeSaisPas: 0, rapides: 0 } : { ...state.signaux, rapides: state.signaux.rapides + (rapid ? 1 : 0) },
      plan: correct ? recordDefiSuccess(state.plan, snapshot.objectif) : state.plan,
      exercise: {
        ...snapshot,
        tentatives: tentative,
        resolu: correct,
        dernier: { reponse: raw.trim().slice(0, 200), lu: result.lu, statut: correct ? "juste" : "faux", remarque: result.remarque },
      },
    },
  };
}

/** Section « Exercice en cours » de l'état du moment. */
export function renderExercise(state: SessionState, justAnswered: boolean): string[] {
  const ex = state.exercise;
  if (ex === null) return [];
  const family = FAMILIES.find((f) => f.id === ex.famille);
  const lines = [
    "",
    "# Exercice en cours",
    "",
    `- ${family?.titre ?? ex.famille}, niveau ${ex.niveau} [${ex.objectif}].`,
    `- Consigne : « ${ex.consigne} » Au tableau : « ${ex.enonce} ».`,
    ex.choix !== null ? `- Choix offerts : ${ex.choix.join(" / ")}.` : null,
    ex.saisie === "texte" ? "- L'enfant écrit sa réponse au clavier du tableau (le code accepte la graphie rectifiée)." : null,
    ex.manipulation !== undefined && ex.manipulation !== null
      ? `- Au tableau, l'enfant répond en manipulant : ${describeManipulation(ex.manipulation)}.${
          ex.saisie === "manipuler" ? " Seule sa réponse au tableau compte (pas une réponse dite ou écrite dans la conversation)." : ""
        }`
      : null,
    ex.aDire !== undefined
      ? "- Dictée : le tableau fait entendre le mot (bouton 🔊). Tu ne connais pas le mot : ne le dis pas, ne l'épelle pas, ne le devine pas."
      : null,
    `- Visuel d'aide : ${ex.aVisuel ? "disponible (outil montrer_aide_visuelle)" : "aucun pour cet exercice ; crée-en un avec afficher_visuel"}.`,
    `- Essais : ${ex.tentatives}.${ex.resolu ? " Réussi." : ""}`,
  ];
  if (ex.dernier !== null) {
    const verdict = ex.dernier.statut === "juste" ? "JUSTE" : "PAS ENCORE JUSTE";
    lines.push(
      `- ${justAnswered ? "Réponse de l'enfant à ce tour-ci" : "Dernière réponse"} : « ${ex.dernier.reponse} »${
        ex.dernier.lu !== null && ex.dernier.lu !== ex.dernier.reponse ? ` (lu : ${ex.dernier.lu})` : ""
      }. Vérification du code : ${verdict}.${ex.dernier.remarque ? ` Erreur reconnue : ${ex.dernier.remarque}.` : ""}`,
    );
  }
  if (ex.examen === true) {
    lines.push("- Question de mini-examen : une seule réponse, pas d'indice. Tu ne connais pas la réponse.");
  } else if (!ex.resolu) {
    lines.push(hintRung(ex));
  }
  lines.push(`- Niveau conseillé pour le prochain exercice de cet objectif : ${recommendedLevel(state, ex.objectif)}.`);
  return lines.filter((l): l is string => l !== null);
}

/** Échelle d'indices (docs/tdah-pedagogie.md) : ce que le prof donne après chaque erreur. */
function hintRung(ex: ExerciseSnapshot): string {
  if (ex.tentatives >= ATTEMPTS_BEFORE_ANSWER) {
    return `- Solution (après ${ATTEMPTS_BEFORE_ANSWER} essais) : ${ex.reponseTexte}. Explique-la étape par étape, puis propose un exercice semblable pour finir sur une réussite.`;
  }
  switch (ex.tentatives) {
    case 0:
      return "- Tu ne connais pas la réponse : ne la devine pas.";
    case 1:
      return "- Échelle d'indices, indice 1 : une question qui oriente (« Regarde… »), sans visuel et sans la réponse.";
    case 2:
      return "- Échelle d'indices, indice 2 : un visuel (montrer_aide_visuelle, ou afficher_visuel) ou un exemple semblable plus simple.";
    default:
      return `- Échelle d'indices, indice 3 : fais la première étape avec lui${
        ex.premiereEtape !== undefined ? ` (« ${ex.premiereEtape} »)` : ""
      }, puis laisse-le finir. Tu ne connais toujours pas la réponse finale.`;
  }
}

/** « Je sais pas » répétés : un signal de décrochage (compté par le code). */
const DONT_KNOW = /\b(?:je (?:ne )?sais (?:pas|plus)|j sais pas|chais pas|sais pas|aucune idee|je le sais pas)\b/;

/** Note un message de l'enfant (autre qu'une réponse vérifiée) pour les signaux de décrochage. */
export function noteChildMessage(state: SessionState, text: string): SessionState {
  if (!DONT_KNOW.test(normalizeText(text))) return state;
  return { ...state, signaux: { ...state.signaux, jeSaisPas: state.signaux.jeSaisPas + 1 } };
}

/** Section « Exercices offerts » : objectifs validés de l'année pour lesquels le code génère des exercices. */
export function renderOfferedExercises(
  catalog: readonly Objective[],
  examObjectives: ReadonlySet<string>,
  francais: FrenchBank | null = null,
): string[] {
  const byId = new Map(catalog.map((o) => [o.id, o]));
  const offered = FAMILIES.filter((family) => frenchFamilyReady(family, francais)).flatMap((family) =>
    family.objectifs
      .filter((id) => byId.has(id))
      .map((id) => ({ id, family, objective: byId.get(id) as Objective, exam: examObjectives.has(id) })),
  ).sort((a, b) => Number(b.exam) - Number(a.exam));
  if (offered.length === 0) return [];
  return [
    "",
    "# Exercices offerts (générés et corrigés par le code)",
    "",
    "Pour faire pratiquer, appelle proposer_exercice avec un de ces objectifs. Niveaux 1 à 3.",
    ...offered.map(
      (o) =>
        `- [${o.id}] ${o.family.titre}${o.family.theme ? " (thème possible)" : ""}${o.exam ? " — EXAMEN À VENIR" : ""} : ${o.objective.enonce}`,
    ),
  ];
}

/** Famille disponible pour un objectif du catalogue de l'enfant. */
export function practiceFor(catalog: readonly Objective[], objectif: string, francais: FrenchBank | null = null) {
  if (!catalog.some((o) => o.id === objectif)) return null;
  const family = familyForObjective(objectif);
  return family !== null && frenchFamilyReady(family, francais) ? family : null;
}
