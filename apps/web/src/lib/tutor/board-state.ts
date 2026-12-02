import type { BoardExercise, BoardState } from "@/components/board";

/**
 * Règles du tableau, sans affichage : partagées par l'écran de séance de l'enfant et le prototype.
 * Un élément actif à la fois, et le travail de l'enfant n'est jamais effacé sans raison.
 */

/**
 * Un nouveau visuel arrive au tableau. Un exercice déjà réussi s'en va (il est fini) ; un
 * exercice en cours reste : le visuel vient l'aider.
 */
export function withVisual(board: BoardState, visual: NonNullable<BoardState["visual"]>): BoardState {
  return { exercise: board.exercise?.statut === "juste" ? null : board.exercise, visual };
}

/** L'enfant a fini de répondre : réussi, ou une question de mini-examen (une seule chance). */
export function isAnswered(exercise: BoardExercise): boolean {
  return exercise.statut === "juste" || (exercise.examen !== null && exercise.statut === "faux");
}

/**
 * La manipulation reste au tableau tant qu'on y répond, et après une réussite (figée) : l'enfant
 * voit ce qu'il a fait de juste. Une question de mini-examen manquée s'en va.
 */
export function showsManipulation(exercise: BoardExercise): boolean {
  return exercise.manipulation !== null && (!isAnswered(exercise) || exercise.statut === "juste");
}

/**
 * Clé de la manipulation : elle change seulement quand le travail doit repartir à zéro. Ranger :
 * le mot revient sur son étiquette après une erreur, pas après la bonne réponse. Ailleurs,
 * l'enfant garde son travail d'un essai à l'autre.
 */
export function manipulationKey(exercise: BoardExercise): string {
  if (exercise.manipulation?.kind !== "ranger") return exercise.id;
  return `${exercise.id}-${exercise.tentatives - (exercise.statut === "juste" ? 1 : 0)}`;
}
