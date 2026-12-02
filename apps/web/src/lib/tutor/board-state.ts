import type { BoardChoiceView, BoardExercise, BoardState } from "@/components/board";

/**
 * Règles du tableau, sans affichage : partagées par l'écran de séance de l'enfant et le prototype.
 * Un élément actif à la fois, et le travail de l'enfant n'est jamais effacé sans raison.
 */

/**
 * Un nouveau visuel arrive au tableau. Un exercice déjà réussi s'en va (il est fini) ; un
 * exercice en cours reste : le visuel vient l'aider.
 */
export function withVisual(board: BoardState, visual: NonNullable<BoardState["visual"]>): BoardState {
  return { ...board, exercise: board.exercise?.statut === "juste" ? null : board.exercise, visual };
}

/**
 * Le prof passe à une autre notion (ou une autre matière) : le tableau ne garde pas ce qui parlait
 * de l'ancienne. Le visuel s'en va, sauf s'il vient d'arriver pendant ce tour (c'est celui de la
 * nouvelle notion) ; un exercice réussi s'en va, et un exercice pas réussi aussi si le code l'a retiré.
 */
export function withNewNotion(board: BoardState, { keepVisual, dropExercise }: { keepVisual: boolean; dropExercise: boolean }): BoardState {
  const exercise = board.exercise === null || dropExercise || isAnswered(board.exercise) ? null : board.exercise;
  return { ...board, exercise, visual: keepVisual ? board.visual : null };
}

/**
 * Pause bouge : le tableau ne montre qu'elle, avec le bouton « C'est fait ! ». Un exercice
 * réussi et un visuel s'en vont ; un exercice pas encore réussi reste en dessous, pour après.
 */
export function withMoveBreak(board: BoardState, choice: Omit<BoardChoiceView, "touched">): BoardState {
  const exercise = board.exercise !== null && isAnswered(board.exercise) ? null : board.exercise;
  return { exercise, visual: null, choice: { ...choice, touched: null } };
}

/** De nouveaux boutons arrivent : ils remplacent les précédents. */
export function withBoardChoice(board: BoardState, choice: Omit<BoardChoiceView, "touched">): BoardState {
  return { ...board, choice: { ...choice, touched: null } };
}

/**
 * L'enfant répond (bouton touché, ou message dit ou écrit) : les boutons restent, figés, le
 * bouton touché en couleur, le temps que le prof réponde.
 */
export function touchChoice(board: BoardState, optionId: string | null): BoardState {
  if (board.choice === undefined || board.choice === null || board.choice.touched !== null) return board;
  return { ...board, choice: { ...board.choice, touched: optionId ?? "voix" } };
}

/** Fin du tour : des boutons auxquels il a déjà répondu s'en vont (les nouveaux restent). */
export function afterTurn(board: BoardState): BoardState {
  return board.choice !== undefined && board.choice !== null && board.choice.touched !== null ? { ...board, choice: null } : board;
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

/** Le tour a échoué (réseau, serveur) : les boutons redeviennent touchables, l'enfant n'est jamais laissé sans rien. */
export function untouchChoice(board: BoardState): BoardState {
  return board.choice !== undefined && board.choice !== null && board.choice.touched !== null ? { ...board, choice: { ...board.choice, touched: null } } : board;
}
