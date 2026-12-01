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
import type { ExerciseSnapshot, SessionState } from "./state";

/**
 * Pratique (phase 4, étape 2) : le code génère l'exercice, vérifie chaque réponse et tient
 * les compteurs ; le prof reçoit le résultat. La bonne réponse ne lui est donnée qu'après
 * deux essais ratés, pour expliquer la solution (dernière marche de l'échelle d'indices).
 */

export type Level = 1 | 2 | 3;

/** Essais ratés avant que le code donne la bonne réponse au prof. */
export const ATTEMPTS_BEFORE_ANSWER = 2;

/** Niveau conseillé : un cran plus bas après 2 erreurs de suite, un cran plus haut après 3 réussites. */
export function recommendedLevel(state: SessionState, objectif: string): Level {
  const last = state.levels[objectif] ?? 1;
  if (state.consecutiveErrors >= 2) return Math.max(1, last - 1) as Level;
  if (state.consecutiveSuccesses >= 3) return Math.min(3, last + 1) as Level;
  return last;
}

export function snapshotOf(id: string, exercise: ReadyExercise, theme: ExerciseSnapshot["theme"]): ExerciseSnapshot {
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
    aVisuel: exercise.visuel !== null,
    tentatives: 0,
    resolu: false,
    dernier: null,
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
export function applyAnswer(state: SessionState, raw: string, francais: FrenchBank | null = null): AppliedAnswer | null {
  const snapshot = state.exercise;
  if (snapshot === null || snapshot.resolu) return null;
  const exercise = storedExercise(snapshot, francais);
  if (exercise === null) return null;
  const result = checkExercise(exercise, raw);
  if (result.statut === "illisible") return null;
  const correct = result.statut === "juste";
  const tentative = snapshot.tentatives + 1;
  return {
    result,
    attempt: { exerciseId: snapshot.id, objectif: snapshot.objectif, reponse: raw.trim().slice(0, 200), correct, tentative },
    state: {
      ...state,
      consecutiveErrors: correct ? 0 : state.consecutiveErrors + 1,
      consecutiveSuccesses: correct ? state.consecutiveSuccesses + 1 : 0,
      levels: { ...state.levels, [snapshot.objectif]: snapshot.niveau },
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
  if (!ex.resolu && ex.tentatives >= ATTEMPTS_BEFORE_ANSWER) {
    lines.push(`- Bonne réponse, pour expliquer la solution étape par étape : ${ex.reponseTexte}. Puis propose un exercice semblable.`);
  } else if (!ex.resolu) {
    lines.push("- Tu ne connais pas la réponse : ne la devine pas, guide avec un indice.");
  }
  lines.push(`- Niveau conseillé pour le prochain exercice de cet objectif : ${recommendedLevel(state, ex.objectif)}.`);
  return lines.filter((l): l is string => l !== null);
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
