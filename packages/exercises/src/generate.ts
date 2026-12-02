import { type Manipulation, parseManipulation, parseVisual, type QuadFigure, type VisualSpec } from "@mon-prof/visuals";
import { answerText, checkAnswer, type CheckResult, normalizeWord } from "./answers";
import { type ConjugationChoice, type Exercise, type FamilyId, familyForObjective, type FrenchBank, type Level, type Theme } from "./families";
import { firstStep } from "./first-step";
import { MissingFrenchData } from "./francais";
import { createRng } from "./rng";

/** Exercice prêt à montrer : visuel validé, bonne réponse écrite. */
export interface ReadyExercise extends Omit<Exercise, "visuel" | "manipulation" | "illustration"> {
  graine: number;
  /** Indice 3 : la première étape, préparée par le code (jamais la réponse finale). */
  premiereEtape: string | null;
  visuel: VisualSpec | null;
  /** Ce que l'enfant manipule au tableau (validé), ou null. */
  manipulation: Manipulation | null;
  /** Visuel de la question, montré avec elle (validé), ou null. */
  illustration: VisualSpec | null;
  /** Bonne réponse écrite (jamais envoyée au modèle avant deux essais ratés). */
  reponseTexte: string;
}

/**
 * Génère un exercice pour un objectif officiel. Rend null si aucune famille ne couvre
 * cet objectif. La même graine donne toujours le même exercice.
 */
export function generateExercise(args: {
  objectif: string;
  niveau: Level;
  graine: number;
  theme?: Theme | null;
  /** Données de français de l'année (obligatoires pour les familles de français). */
  francais?: FrenchBank | null;
  /** Conjugaison : temps demandé. */
  temps?: ConjugationChoice | null;
  /** Géométrie : la figure demandée. */
  figure?: QuadFigure | null;
  /** Géométrie, sans figure demandée : figures à éviter (déjà réussies). */
  eviter?: readonly QuadFigure[];
}): ReadyExercise | null {
  const family = familyForObjective(args.objectif);
  if (family === null) return null;
  let exercise: Exercise;
  try {
    exercise = family.generate({
      objectif: args.objectif,
      niveau: args.niveau,
      rng: createRng(args.graine),
      theme: family.theme ? (args.theme ?? null) : null,
      francais: family.francais ? (args.francais ?? null) : null,
      temps: args.temps ?? null,
      figure: args.figure ?? null,
      eviter: args.eviter ?? [],
    });
  } catch (error) {
    if (error instanceof MissingFrenchData) return null;
    throw error;
  }
  let visuel: VisualSpec | null = null;
  if (exercise.visuel !== null) {
    const parsed = parseVisual(exercise.visuel);
    if (!parsed.ok) throw new Error(`Visuel invalide pour ${family.id} : ${parsed.error}`);
    visuel = parsed.visual;
  }
  let illustration: VisualSpec | null = null;
  if (exercise.illustration !== undefined) {
    const parsed = parseVisual(exercise.illustration);
    if (!parsed.ok) throw new Error(`Illustration invalide pour ${family.id} : ${parsed.error}`);
    illustration = parsed.visual;
  }
  let manipulation: Manipulation | null = null;
  if (exercise.manipulation !== undefined) {
    const parsed = parseManipulation(exercise.manipulation);
    if (!parsed.ok) throw new Error(`Manipulation invalide pour ${family.id} : ${parsed.error}`);
    manipulation = parsed.manipulation;
  }
  // Une « erreur connue » ne peut jamais être la bonne réponse.
  const answer = exercise.reponse;
  const erreursConnues = exercise.erreursConnues.filter((e) => {
    if (answer.kind === "nombre") return e.centiemes !== answer.centiemes;
    if (answer.kind === "mot") return e.texte === undefined || !answer.attendus.some((a) => normalizeWord(a) === normalizeWord(e.texte ?? ""));
    return true;
  });
  return {
    ...exercise,
    erreursConnues,
    graine: args.graine,
    visuel,
    manipulation,
    illustration,
    premiereEtape: firstStep(exercise, visuel, manipulation),
    reponseTexte: answerText(answer),
  };
}

/** Vérifie une réponse à un exercice (pavé, clavier ou voix). */
export function checkExercise(exercise: Pick<ReadyExercise, "reponse" | "erreursConnues">, raw: string): CheckResult {
  return checkAnswer(exercise.reponse, raw, exercise.erreursConnues);
}

export type { FamilyId, Level, Theme };
