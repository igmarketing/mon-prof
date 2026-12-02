import { type Card, createEmptyCard, fsrs, type Grade, Rating, State } from "ts-fsrs";
import { daysBetween, formatDateFr, quebecDate } from "./calendar";

/**
 * Maîtrise des objectifs (phase 5 ; docs/memoire.md, « Mémoire structurée »). Calculée par le
 * code à partir des réponses vérifiées, jamais par l'IA. Répétition espacée avec FSRS
 * (bibliothèque ts-fsrs, MIT).
 *
 * Une révision par objectif et par jour : le premier exercice de la journée sur une notion
 * mesure ce que l'enfant a retenu ; les suivants, le même jour, sont de la pratique.
 * - juste du premier coup : « Good » ;
 * - juste au deuxième essai : « Hard » ;
 * - sinon (ratée, ou réussie avec des indices) : « Again ».
 *
 * L'état d'un objectif se recalcule en rejouant toutes ses réponses de l'année : le résultat
 * ne dépend pas de l'ordre des enregistrements et se corrige tout seul (une réponse arrivée
 * plus tard le même jour fait passer « Again » à « Hard »).
 */

/** Une réponse vérifiée, pour le rejeu. */
export interface MasteryAttempt {
  at: Date;
  exerciseId: string;
  /** 1 = premier essai de l'exercice. */
  attemptNumber: number;
  correct: boolean;
}

export interface MasteryCard {
  due: Date;
  stability: number;
  difficulty: number;
  state: number;
  reps: number;
  lapses: number;
  lastReview: Date | null;
  /** Jour de la dernière révision au Québec (AAAA-MM-JJ). */
  lastReviewDay: string | null;
  /** Dernière note donnée par le code (1 Again, 2 Hard, 3 Good). */
  lastRating: number | null;
  /** Stabilité avant la dernière révision (pour repérer une notion qui change de niveau). */
  previousStability: number | null;
  /** Toutes les réponses de l'année sur cet objectif, et les justes. */
  attempts: number;
  successes: number;
  lastPracticedAt: Date | null;
}

/** Réglages FSRS : une révision par jour, donc sans étapes d'apprentissage en minutes. */
const scheduler = fsrs({ request_retention: 0.9, maximum_interval: 365, enable_fuzz: false, enable_short_term: false });

/** Note de la révision du jour, d'après les essais du premier exercice de la journée. */
export function ratingOf(attempts: readonly Pick<MasteryAttempt, "attemptNumber" | "correct">[]): Grade {
  const sorted = [...attempts].sort((a, b) => a.attemptNumber - b.attemptNumber);
  const first = sorted[0];
  if (first?.correct === true) return Rating.Good;
  if (sorted[1]?.correct === true) return Rating.Hard;
  return Rating.Again;
}

/** Rejoue les réponses d'un objectif (une année scolaire) ; null s'il n'y en a aucune. */
export function replayMastery(attempts: readonly MasteryAttempt[]): MasteryCard | null {
  if (attempts.length === 0) return null;
  const sorted = [...attempts].sort((a, b) => a.at.getTime() - b.at.getTime());
  // Exercices dans l'ordre de leur première réponse ; leur jour est celui de cette réponse.
  const byExercise = new Map<string, MasteryAttempt[]>();
  for (const a of sorted) {
    const list = byExercise.get(a.exerciseId);
    if (list === undefined) byExercise.set(a.exerciseId, [a]);
    else list.push(a);
  }
  const reviews: { day: string; at: Date; rating: Grade }[] = [];
  for (const list of byExercise.values()) {
    const first = list[0] as MasteryAttempt;
    const day = quebecDate(first.at);
    if (reviews.some((r) => r.day === day)) continue;
    reviews.push({ day, at: first.at, rating: ratingOf(list) });
  }
  reviews.sort((a, b) => a.at.getTime() - b.at.getTime());

  let card: Card = createEmptyCard((reviews[0] as { at: Date }).at);
  let previousStability: number | null = null;
  for (const review of reviews) {
    previousStability = card.reps > 0 ? card.stability : null;
    card = scheduler.next(card, review.at, review.rating).card;
  }
  const last = reviews.at(-1);
  return {
    due: card.due,
    stability: card.stability,
    difficulty: card.difficulty,
    state: card.state,
    reps: card.reps,
    lapses: card.lapses,
    lastReview: card.last_review ?? null,
    lastReviewDay: last?.day ?? null,
    lastRating: last?.rating ?? null,
    previousStability,
    attempts: sorted.length,
    successes: sorted.filter((a) => a.correct).length,
    lastPracticedAt: sorted.at(-1)?.at ?? null,
  };
}

// ---------------------------------------------------------------------------
// Niveaux montrés au parent (et au prof)
// ---------------------------------------------------------------------------

export const MASTERY_LEVELS = ["non_vue", "apprentissage", "consolidation", "maitrisee", "a_revoir"] as const;
export type MasteryLevel = (typeof MASTERY_LEVELS)[number];

export const MASTERY_LEVEL_INFO: Record<MasteryLevel, { libelle: string; explication: string }> = {
  non_vue: { libelle: "Non vue", explication: "jamais pratiquée cette année" },
  apprentissage: { libelle: "En apprentissage", explication: "retenue moins de 4 jours" },
  consolidation: { libelle: "En consolidation", explication: "retenue de 4 à 20 jours" },
  maitrisee: { libelle: "Maîtrisée", explication: "retenue 21 jours ou plus" },
  a_revoir: { libelle: "À revoir", explication: "déjà consolidée, sa révision est due" },
};

/** Stabilité (jours avant que le souvenir passe sous 90 %) qui marque chaque niveau. */
export const CONSOLIDATION_DAYS = 4;
export const MASTERED_DAYS = 21;

/** Niveau selon la stabilité seulement (sans tenir compte de l'échéance). */
export function stabilityLevel(stability: number): "apprentissage" | "consolidation" | "maitrisee" {
  if (stability >= MASTERED_DAYS) return "maitrisee";
  if (stability >= CONSOLIDATION_DAYS) return "consolidation";
  return "apprentissage";
}

/** Niveau d'un objectif maintenant. */
export function masteryLevel(card: Pick<MasteryCard, "reps" | "stability" | "due"> | null, now: Date): MasteryLevel {
  if (card === null || card.reps === 0) return "non_vue";
  const level = stabilityLevel(card.stability);
  if (level !== "apprentissage" && card.due.getTime() <= now.getTime()) return "a_revoir";
  return level;
}

/** La révision de cet objectif est-elle due ? */
export function isDue(card: Pick<MasteryCard, "reps" | "due">, now: Date): boolean {
  return card.reps > 0 && card.due.getTime() <= now.getTime();
}

/** Probabilité (0 à 1) que l'enfant se souvienne de la notion maintenant. */
export function retrievability(card: MasteryCard, now: Date): number {
  if (card.reps === 0 || card.lastReview === null) return 0;
  return scheduler.get_retrievability(
    {
      due: card.due,
      stability: card.stability,
      difficulty: card.difficulty,
      elapsed_days: 0,
      scheduled_days: 0,
      learning_steps: 0,
      reps: card.reps,
      lapses: card.lapses,
      state: card.state as State,
      last_review: card.lastReview,
    },
    now,
    false,
  );
}

/** Une ligne de maîtrise pour le choix des révisions. */
export interface MasteryEntry {
  objectif: string;
  card: MasteryCard;
}

/** Révisions dues parmi les objectifs offerts, les plus en retard d'abord. */
export function dueReviews(entries: readonly MasteryEntry[], now: Date, offered: ReadonlySet<string>, max = 5): MasteryEntry[] {
  return entries
    .filter((e) => offered.has(e.objectif) && isDue(e.card, now))
    .sort((a, b) => a.card.due.getTime() - b.card.due.getTime())
    .slice(0, max);
}

/**
 * Réchauffement : des révisions dues déjà réussies la dernière fois (un succès rapide, au
 * niveau 1), puis, pour compléter, les objectifs réussis du premier coup un autre jour.
 */
export function warmupFromMastery(
  entries: readonly MasteryEntry[],
  now: Date,
  offered: ReadonlySet<string>,
  fallback: readonly string[],
  max = 3,
): string[] {
  const due = dueReviews(entries, now, offered, entries.length)
    .filter((e) => (e.card.lastRating ?? 0) >= Rating.Hard)
    .map((e) => e.objectif);
  return [...new Set([...due, ...fallback])].slice(0, max);
}

/** Faits de progrès sur la maîtrise : une notion qui monte de niveau aujourd'hui. */
export function masteryProgressFacts(
  entries: readonly MasteryEntry[],
  today: string,
  titleOf: (objectif: string) => string,
): string[] {
  const rank = { apprentissage: 0, consolidation: 1, maitrisee: 2 } as const;
  const facts: string[] = [];
  for (const { objectif, card } of entries) {
    if (card.lastReviewDay !== today || card.previousStability === null) continue;
    const before = stabilityLevel(card.previousStability);
    const after = stabilityLevel(card.stability);
    if (rank[after] > rank[before]) {
      facts.push(`« ${titleOf(objectif)} » est passée de « ${MASTERY_LEVEL_INFO[before].libelle.toLowerCase()} » à « ${MASTERY_LEVEL_INFO[after].libelle.toLowerCase()} » aujourd'hui.`);
    }
  }
  return facts;
}

/** Une révision due, telle que le contexte du prof la montre. */
export interface DueReview {
  objectif: string;
  titre: string;
  card: Pick<MasteryCard, "due" | "lastReviewDay">;
}

/** Lignes « Révisions dues » du contexte du prof. */
export function renderDueReviews(due: readonly DueReview[], today: string): string[] {
  if (due.length === 0) return ["- Révisions dues : aucune pour l'instant."];
  return [
    "- Révisions dues (répétition espacée calculée par le code ; 3e choix de « Choisir quoi pratiquer ») :",
    ...due.map((e) => {
      const late = Math.max(0, daysBetween(quebecDate(e.card.due), today));
      return `  - [${e.objectif}] ${e.titre} (dernière pratique : ${
        e.card.lastReviewDay === null ? "inconnue" : formatDateFr(e.card.lastReviewDay)
      }${late > 0 ? `, révision due depuis ${late} jour${late > 1 ? "s" : ""}` : ""})`;
    }),
  ];
}
