import { attempts, type Database, exercises, mastery, schoolYears } from "@mon-prof/db";
import { type MasteryCard, type MasteryEntry, replayMastery } from "@mon-prof/tutor";
import { and, asc, eq } from "drizzle-orm";

/**
 * Maîtrise des objectifs en base (phase 5 ; docs/memoire.md). Chaque ligne est recalculée par
 * le code en rejouant les réponses vérifiées de l'année (`replayMastery`) : jamais par l'IA.
 */

async function attemptsFor(db: Database, childId: string, schoolYearId: string, objectiveId?: string) {
  return db
    .select({
      objectif: exercises.objectiveId,
      exerciseId: attempts.exerciseId,
      at: attempts.createdAt,
      attemptNumber: attempts.attemptNumber,
      correct: attempts.correct,
    })
    .from(attempts)
    .innerJoin(exercises, eq(attempts.exerciseId, exercises.id))
    .where(
      and(
        eq(exercises.childId, childId),
        eq(exercises.schoolYearId, schoolYearId),
        ...(objectiveId !== undefined ? [eq(exercises.objectiveId, objectiveId)] : []),
      ),
    )
    .orderBy(asc(attempts.createdAt));
}

function rowValues(card: MasteryCard) {
  return {
    due: card.due,
    stability: card.stability,
    difficulty: card.difficulty,
    state: card.state,
    reps: card.reps,
    lapses: card.lapses,
    lastReview: card.lastReview,
    lastReviewDay: card.lastReviewDay,
    lastRating: card.lastRating,
    previousStability: card.previousStability,
    attempts: card.attempts,
    successes: card.successes,
    lastPracticedAt: card.lastPracticedAt,
  };
}

async function save(db: Database, childId: string, schoolYearId: string, objectiveId: string, card: MasteryCard): Promise<void> {
  const values = rowValues(card);
  await db
    .insert(mastery)
    .values({ childId, schoolYearId, objectiveId, ...values })
    .onConflictDoUpdate({ target: [mastery.childId, mastery.schoolYearId, mastery.objectiveId], set: values });
}

/** Recalcule la maîtrise d'un objectif (après une réponse vérifiée). */
export async function refreshMastery(db: Database, childId: string, schoolYearId: string, objectiveId: string): Promise<void> {
  const rows = await attemptsFor(db, childId, schoolYearId, objectiveId);
  const card = replayMastery(rows);
  if (card !== null) await save(db, childId, schoolYearId, objectiveId, card);
}

/** Recalcule toute la maîtrise de l'année (au début d'une séance : se corrige toute seule). */
export async function rebuildMastery(db: Database, childId: string, schoolYearId: string): Promise<void> {
  const rows = await attemptsFor(db, childId, schoolYearId);
  const byObjective = new Map<string, typeof rows>();
  for (const r of rows) {
    const list = byObjective.get(r.objectif);
    if (list === undefined) byObjective.set(r.objectif, [r]);
    else list.push(r);
  }
  for (const [objectiveId, list] of byObjective) {
    const card = replayMastery(list);
    if (card !== null) await save(db, childId, schoolYearId, objectiveId, card);
  }
}

/**
 * Au démarrage : la maîtrise de l'année active de chaque enfant est recalculée (réponses
 * d'avant la phase 5, ou changement des règles de calcul).
 */
export async function rebuildAllMastery(db: Database): Promise<void> {
  const years = await db.select({ id: schoolYears.id, childId: schoolYears.childId }).from(schoolYears).where(eq(schoolYears.active, true));
  for (const year of years) await rebuildMastery(db, year.childId, year.id);
}

/** Maîtrise de l'année, une entrée par objectif pratiqué. */
export async function masteryEntries(db: Database, childId: string, schoolYearId: string): Promise<MasteryEntry[]> {
  const rows = await db
    .select()
    .from(mastery)
    .where(and(eq(mastery.childId, childId), eq(mastery.schoolYearId, schoolYearId)))
    .orderBy(asc(mastery.due));
  return rows.map((r) => ({
    objectif: r.objectiveId,
    card: {
      due: r.due,
      stability: r.stability,
      difficulty: r.difficulty,
      state: r.state,
      reps: r.reps,
      lapses: r.lapses,
      lastReview: r.lastReview,
      lastReviewDay: r.lastReviewDay,
      lastRating: r.lastRating,
      previousStability: r.previousStability,
      attempts: r.attempts,
      successes: r.successes,
      lastPracticedAt: r.lastPracticedAt,
    },
  }));
}
