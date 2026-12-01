import { parseVisual, type VisualSpec } from "@mon-prof/visuals";
import { answerText, checkAnswer, type CheckResult } from "./answers";
import { type Exercise, type FamilyId, familyForObjective, type Level, type Theme } from "./families";
import { createRng } from "./rng";

/** Exercice prêt à montrer : visuel validé, bonne réponse écrite. */
export interface ReadyExercise extends Omit<Exercise, "visuel"> {
  graine: number;
  visuel: VisualSpec | null;
  /** Bonne réponse écrite (jamais envoyée au modèle avant deux essais ratés). */
  reponseTexte: string;
}

/**
 * Génère un exercice pour un objectif officiel. Rend null si aucune famille ne couvre
 * cet objectif. La même graine donne toujours le même exercice.
 */
export function generateExercise(args: { objectif: string; niveau: Level; graine: number; theme?: Theme | null }): ReadyExercise | null {
  const family = familyForObjective(args.objectif);
  if (family === null) return null;
  const exercise = family.generate({
    objectif: args.objectif,
    niveau: args.niveau,
    rng: createRng(args.graine),
    theme: family.theme ? (args.theme ?? null) : null,
  });
  let visuel: VisualSpec | null = null;
  if (exercise.visuel !== null) {
    const parsed = parseVisual(exercise.visuel);
    if (!parsed.ok) throw new Error(`Visuel invalide pour ${family.id} : ${parsed.error}`);
    visuel = parsed.visual;
  }
  // Une « erreur connue » ne peut jamais être la bonne réponse.
  const answer = exercise.reponse;
  const erreursConnues = exercise.erreursConnues.filter((e) => answer.kind !== "nombre" || e.centiemes !== answer.centiemes);
  return { ...exercise, erreursConnues, graine: args.graine, visuel, reponseTexte: answerText(answer) };
}

/** Vérifie une réponse à un exercice (pavé, clavier ou voix). */
export function checkExercise(exercise: Pick<ReadyExercise, "reponse" | "erreursConnues">, raw: string): CheckResult {
  return checkAnswer(exercise.reponse, raw, exercise.erreursConnues);
}

export type { FamilyId, Level, Theme };
