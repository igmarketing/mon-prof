import type { Objective } from "@mon-prof/curriculum";
import {
  type AnswerChannel,
  attempts,
  type Database,
  exams,
  exercises,
  miniExams,
  type ParentAlertReason,
  parentAlerts,
  type SchoolNoteKind as DbSchoolNoteKind,
  schoolNotes,
  type SessionEventKind,
  sessionEvents,
  tutoringSessions,
} from "@mon-prof/db";
import {
  type AttemptRecord,
  type HistoryMessage,
  historyNoteOf,
  initialSessionState,
  parseSessionMemory,
  parseSessionState,
  quebecDate,
  type RecentSession,
  type SchoolNote,
  type SessionMemory,
  type SessionState,
  starsOf,
  type TutorStore,
  type UpcomingExam,
} from "@mon-prof/tutor";
import { and, asc, count, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";

/**
 * Séances, événements, alertes au parent et examens. Ce sont des données d'enfants :
 * elles vont en base seulement, jamais dans les journaux (aucun console.* ici).
 */

export interface OpenSession {
  id: string;
  startedAt: Date;
  state: SessionState;
  isNew: boolean;
  /** Mémoire lue pour cette séance (Hindsight), ou null si pas encore lue. */
  memory: SessionMemory | null;
}

/** Reprend la séance demandée (si elle est bien à cet enfant), sinon en ouvre une nouvelle. */
export async function openSession(db: Database, childId: string, sessionId: string | null): Promise<OpenSession> {
  if (sessionId !== null) {
    const [row] = await db
      .select()
      .from(tutoringSessions)
      .where(and(eq(tutoringSessions.id, sessionId), eq(tutoringSessions.childId, childId)))
      .limit(1);
    if (row !== undefined) {
      return { id: row.id, startedAt: row.startedAt, state: parseSessionState(row.state), isNew: false, memory: parseSessionMemory(row.memory) };
    }
  }
  const state = initialSessionState();
  const [row] = await db
    .insert(tutoringSessions)
    .values({ childId, state })
    .returning({ id: tutoringSessions.id, startedAt: tutoringSessions.startedAt });
  return { id: row.id, startedAt: row.startedAt, state, isNew: true, memory: null };
}

/** Mémoire de la séance (modèles mentaux et souvenirs), écrite à part de l'état du tour. */
export async function readSessionMemory(db: Database, sessionId: string): Promise<SessionMemory | null> {
  const [row] = await db.select({ memory: tutoringSessions.memory }).from(tutoringSessions).where(eq(tutoringSessions.id, sessionId)).limit(1);
  return row === undefined ? null : parseSessionMemory(row.memory);
}

export async function writeSessionMemory(db: Database, sessionId: string, memory: SessionMemory): Promise<void> {
  await db.update(tutoringSessions).set({ memory }).where(eq(tutoringSessions.id, sessionId));
}

/** Messages de l'enfant et du prof, dans l'ordre. */
export async function loadHistory(db: Database, sessionId: string): Promise<HistoryMessage[]> {
  const rows = await db
    .select({ kind: sessionEvents.kind, text: sessionEvents.text, data: sessionEvents.data })
    .from(sessionEvents)
    .where(and(eq(sessionEvents.sessionId, sessionId), inArray(sessionEvents.kind, ["enfant", "prof", "outil"])))
    .orderBy(asc(sessionEvents.seq));
  // Les outils deviennent des notes (visuel montré, exercice posé, vérification) : le prof sait
  // ce qu'il a déjà mis au tableau et ne redessine pas la même chose en boucle.
  return rows.flatMap((r): HistoryMessage[] => {
    if (r.kind === "outil") {
      const data = r.data as { ok?: unknown; event?: unknown } | null;
      const note = data?.ok === true ? historyNoteOf(data.event) : null;
      return note === null ? [] : [{ role: "note", text: note }];
    }
    if (r.text === null || r.text.trim() === "") return [];
    return [{ role: r.kind === "enfant" ? "user" : "assistant", text: r.text }];
  });
}

export async function appendEvent(
  db: Database,
  sessionId: string,
  kind: SessionEventKind,
  text: string | null,
  data: Record<string, unknown> | null = null,
): Promise<void> {
  await db.insert(sessionEvents).values({ sessionId, kind, text, data });
}

/**
 * Ce que la voix doit dire pour la dictée en cours de cette séance (« un piano »), ou null.
 * Le mot reste côté serveur : il n'est jamais dans les événements ni envoyé au modèle.
 */
export async function dictationToSpeak(
  db: Database,
  sessionId: string,
  exerciseId: string,
): Promise<{ childId: string; text: string } | null> {
  const [row] = await db
    .select({ childId: tutoringSessions.childId, state: tutoringSessions.state })
    .from(tutoringSessions)
    .where(eq(tutoringSessions.id, sessionId))
    .limit(1);
  if (row === undefined) {
    return null;
  }
  const exercise = parseSessionState(row.state).exercise;
  if (exercise === null || exercise.id !== exerciseId || exercise.aDire === undefined) {
    return null;
  }
  return { childId: row.childId, text: exercise.aDire };
}

/** Un mini-examen pour le Suivi du parent : date, réussites, détail par notion. */
export interface MiniExamView {
  id: string;
  createdAt: Date;
  successes: number;
  total: number;
  /** Par notion, dans l'ordre des questions : réussites sur questions. */
  parNotion: { objectif: string; reussites: number; questions: number }[];
}

const MiniExamResults = z.array(z.object({ objectif: z.string(), niveau: z.number().int(), juste: z.boolean() }));

/** Derniers mini-examens de l'enfant, les plus récents d'abord. */
export async function listMiniExams(db: Database, childId: string, limit = 10): Promise<MiniExamView[]> {
  const rows = await db
    .select()
    .from(miniExams)
    .where(eq(miniExams.childId, childId))
    .orderBy(desc(miniExams.createdAt))
    .limit(limit);
  return rows.map((r) => {
    const parsed = MiniExamResults.safeParse(r.results);
    const results = parsed.success ? parsed.data : [];
    const parNotion: MiniExamView["parNotion"] = [];
    for (const q of results) {
      let entry = parNotion.find((p) => p.objectif === q.objectif);
      if (entry === undefined) {
        entry = { objectif: q.objectif, reussites: 0, questions: 0 };
        parNotion.push(entry);
      }
      entry.questions += 1;
      if (q.juste) entry.reussites += 1;
    }
    return { id: r.id, createdAt: r.createdAt, successes: r.successes, total: r.total, parNotion };
  });
}

/** Une séance pour le Suivi du parent : date, météo de l'humeur, étoiles, étapes faites. */
export interface SessionSummary {
  id: string;
  startedAt: Date;
  humeur: SessionState["humeur"];
  etoiles: number;
  etapes: number;
  ended: boolean;
}

/** Dernières séances de l'enfant (avec au moins un message), les plus récentes d'abord. */
export async function listRecentSessions(db: Database, childId: string, limit = 10): Promise<SessionSummary[]> {
  const rows = await db
    .select({ id: tutoringSessions.id, startedAt: tutoringSessions.startedAt, state: tutoringSessions.state })
    .from(tutoringSessions)
    .where(eq(tutoringSessions.childId, childId))
    .orderBy(desc(tutoringSessions.startedAt))
    .limit(limit * 3);
  return rows
    .map((r) => ({ id: r.id, startedAt: r.startedAt, state: parseSessionState(r.state) }))
    .filter((r) => r.state.childTurns > 0)
    .slice(0, limit)
    .map((r) => ({
      id: r.id,
      startedAt: r.startedAt,
      humeur: r.state.humeur,
      etoiles: starsOf(r.state.plan),
      etapes: r.state.plan.faites.length,
      ended: r.state.ended,
    }));
}

export async function saveSessionState(db: Database, sessionId: string, state: SessionState, now: Date): Promise<void> {
  await db
    .update(tutoringSessions)
    .set({ state, lastActivityAt: now, ...(state.ended ? { endedAt: sql`coalesce(${tutoringSessions.endedAt}, now())` } : {}) })
    .where(eq(tutoringSessions.id, sessionId));
}

/**
 * L'enfant arrête pour aujourd'hui : ses séances encore ouvertes sont fermées (le navigateur
 * en ouvrira une nouvelle au retour). Rend leurs identifiants, pour les envoyer à la mémoire.
 */
export async function closeOpenSessions(db: Database, childId: string, now: Date): Promise<string[]> {
  const rows = await db
    .update(tutoringSessions)
    .set({ endedAt: now })
    .where(and(eq(tutoringSessions.childId, childId), isNull(tutoringSessions.endedAt)))
    .returning({ id: tutoringSessions.id });
  return rows.map((r) => r.id);
}

/** Ce que les outils du prof enregistrent, pour cet enfant et cette séance. */
export function dbTutorStore(db: Database, childId: string, sessionId: string, schoolYearId: string | null = null): TutorStore {
  return {
    saveSchoolNote: async (n) => {
      await db.insert(schoolNotes).values({
        childId,
        schoolYearId,
        sessionId,
        kind: n.kind as DbSchoolNoteKind,
        subject: n.matiere,
        themeIds: n.themes,
        objectiveIds: n.objectifs,
        note: n.note,
      });
    },
    saveExercise: async (exercise) => {
      const [row] = await db
        .insert(exercises)
        .values({
          childId,
          sessionId,
          schoolYearId,
          objectiveId: exercise.objectif,
          family: exercise.famille,
          level: exercise.niveau,
          seed: exercise.graine,
          theme: exercise.theme,
          statement: exercise.enonce,
          answer: exercise.reponseTexte,
        })
        .returning({ id: exercises.id });
      return row.id;
    },
    saveAlert: async ({ motif, resume }) => {
      await db.insert(parentAlerts).values({ childId, sessionId, reason: motif as ParentAlertReason, summary: resume });
    },
    saveObservation: async (observation) => {
      await appendEvent(db, sessionId, "observation", observation);
    },
    saveMiniExam: async (m) => {
      await db.insert(miniExams).values({
        childId,
        sessionId,
        examId: m.examId,
        objectiveIds: m.objectifs,
        results: m.results,
        successes: m.successes,
        total: m.total,
      });
    },
    saveExam: async (exam) => {
      const values = {
        childId,
        sessionId,
        subject: exam.matiere,
        examDate: exam.date,
        description: exam.description,
        objectiveIds: exam.objectifs,
        unmatchedNotions: exam.notionsSansObjectif,
      };
      await db
        .insert(exams)
        .values(values)
        .onConflictDoUpdate({
          target: [exams.childId, exams.examDate, exams.subject],
          set: {
            sessionId,
            description: values.description,
            objectiveIds: values.objectiveIds,
            unmatchedNotions: values.unmatchedNotions,
          },
        });
    },
  };
}

/** Examens d'aujourd'hui et des jours suivants, avec leurs objectifs (ceux encore au catalogue). */
export async function upcomingExams(
  db: Database,
  childId: string,
  today: string,
  catalog: readonly Objective[],
  limit = 5,
): Promise<UpcomingExam[]> {
  const rows = await db
    .select()
    .from(exams)
    .where(and(eq(exams.childId, childId), gte(exams.examDate, today)))
    .orderBy(asc(exams.examDate))
    .limit(limit);
  const byId = new Map(catalog.map((o) => [o.id, o]));
  return rows.map((r) => ({
    id: r.id,
    date: r.examDate,
    matiere: r.subject,
    description: r.description,
    objectifs: r.objectiveIds.map((id) => byId.get(id)).filter((o): o is Objective => o !== undefined),
    notionsSansObjectif: r.unmatchedNotions,
  }));
}

// ---------------------------------------------------------------------------
// Espace parent
// ---------------------------------------------------------------------------

export interface ParentAlertView {
  id: string;
  reason: ParentAlertReason;
  summary: string;
  createdAt: Date;
  seen: boolean;
}

export async function listAlerts(db: Database, childId: string, limit = 30): Promise<ParentAlertView[]> {
  const rows = await db
    .select()
    .from(parentAlerts)
    .where(eq(parentAlerts.childId, childId))
    .orderBy(desc(parentAlerts.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    reason: r.reason,
    summary: r.summary,
    createdAt: r.createdAt,
    seen: r.seenAt !== null,
  }));
}

export async function markAlertSeen(db: Database, childId: string, alertId: string): Promise<void> {
  await db
    .update(parentAlerts)
    .set({ seenAt: new Date() })
    .where(and(eq(parentAlerts.id, alertId), eq(parentAlerts.childId, childId), isNull(parentAlerts.seenAt)));
}

/** Nombre d'alertes non lues par enfant (accueil de l'espace parent). */
export async function unseenAlertCounts(db: Database): Promise<Map<string, number>> {
  const rows = await db
    .select({ childId: parentAlerts.childId, n: count() })
    .from(parentAlerts)
    .where(isNull(parentAlerts.seenAt))
    .groupBy(parentAlerts.childId);
  return new Map(rows.map((r) => [r.childId, Number(r.n)]));
}

export interface ExamView {
  id: string;
  subject: "francais" | "mathematique";
  examDate: string;
  description: string;
  objectiveIds: string[];
  unmatchedNotions: string[];
}

export async function listUpcomingExams(db: Database, childId: string, today: string): Promise<ExamView[]> {
  const rows = await db
    .select()
    .from(exams)
    .where(and(eq(exams.childId, childId), gte(exams.examDate, today)))
    .orderBy(asc(exams.examDate));
  return rows.map((r) => ({
    id: r.id,
    subject: r.subject,
    examDate: r.examDate,
    description: r.description,
    objectiveIds: r.objectiveIds,
    unmatchedNotions: r.unmatchedNotions,
  }));
}

export async function deleteExam(db: Database, childId: string, examId: string): Promise<void> {
  await db.delete(exams).where(and(eq(exams.id, examId), eq(exams.childId, childId)));
}

// ---------------------------------------------------------------------------
// Tentatives et faits de progrès (phase 4, étape 2)
// ---------------------------------------------------------------------------

export async function recordAttempt(
  db: Database,
  attempt: {
    exerciseId: string;
    childId: string;
    answer: string;
    correct: boolean;
    attemptNumber: number;
    channel: AnswerChannel;
    createdAt?: Date;
  },
): Promise<void> {
  await db.insert(attempts).values(attempt);
}

/** Tentatives des 30 derniers jours et jours de pratique des 7 derniers jours (heure du Québec). */
export async function progressData(
  db: Database,
  childId: string,
  now: Date,
): Promise<{ attempts: AttemptRecord[]; practiceDays: string[]; starDays: string[] }> {
  const since30 = new Date(now.getTime() - 30 * 86_400_000);
  const since7 = new Date(now.getTime() - 7 * 86_400_000);
  const rows = await db
    .select({ at: attempts.createdAt, objectif: exercises.objectiveId, correct: attempts.correct, n: attempts.attemptNumber })
    .from(attempts)
    .innerJoin(exercises, eq(attempts.exerciseId, exercises.id))
    .where(and(eq(attempts.childId, childId), gte(attempts.createdAt, since30)))
    .orderBy(asc(attempts.createdAt));
  const sessions = await db
    .select({ at: tutoringSessions.startedAt, state: tutoringSessions.state })
    .from(tutoringSessions)
    .where(and(eq(tutoringSessions.childId, childId), gte(tutoringSessions.startedAt, since7)));
  return {
    attempts: rows.map((r) => ({ day: quebecDate(r.at), objectif: r.objectif, correct: r.correct, firstTry: r.n === 1 })),
    practiceDays: sessions.filter((s) => parseSessionState(s.state).childTurns > 0).map((s) => quebecDate(s.at)),
    // Jours avec au moins une étoile (une étape de séance faite).
    starDays: sessions.filter((s) => starsOf(parseSessionState(s.state).plan) > 0).map((s) => quebecDate(s.at)),
  };
}

// ---------------------------------------------------------------------------
// Ce que l'enfant dit de l'école et dernières séances (ouverture guidée)
// ---------------------------------------------------------------------------

/**
 * Ce que l'enfant a dit de l'école (en classe, difficile, facile), les plus récentes d'abord,
 * pour l'année scolaire en cours (et les notes sans année).
 */
export async function schoolNotesFor(db: Database, childId: string, schoolYearId: string | null, limit = 40): Promise<SchoolNote[]> {
  const rows = await db
    .select()
    .from(schoolNotes)
    .where(eq(schoolNotes.childId, childId))
    .orderBy(desc(schoolNotes.createdAt))
    .limit(limit);
  return rows
    .filter((r) => schoolYearId === null || r.schoolYearId === null || r.schoolYearId === schoolYearId)
    .map((r) => ({
      kind: r.kind,
      matiere: r.subject,
      themes: r.themeIds,
      objectifs: r.objectiveIds,
      note: r.note,
      day: quebecDate(r.createdAt),
    }));
}

/** Une note d'école pour le Suivi du parent. */
export interface SchoolNoteView extends SchoolNote {
  id: string;
  createdAt: Date;
}

export async function listSchoolNotes(db: Database, childId: string, limit = 12): Promise<SchoolNoteView[]> {
  const rows = await db
    .select()
    .from(schoolNotes)
    .where(eq(schoolNotes.childId, childId))
    .orderBy(desc(schoolNotes.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    createdAt: r.createdAt,
    kind: r.kind,
    matiere: r.subject,
    themes: r.themeIds,
    objectifs: r.objectiveIds,
    note: r.note,
    day: quebecDate(r.createdAt),
  }));
}

export async function deleteSchoolNote(db: Database, childId: string, noteId: string): Promise<void> {
  await db.delete(schoolNotes).where(and(eq(schoolNotes.id, noteId), eq(schoolNotes.childId, childId)));
}

/** L'enfant a-t-il déjà parlé au prof dans une autre séance ? */
export async function hasPreviousSession(db: Database, childId: string, currentSessionId: string): Promise<boolean> {
  const rows = await db
    .select({ id: tutoringSessions.id, state: tutoringSessions.state })
    .from(tutoringSessions)
    .where(eq(tutoringSessions.childId, childId))
    .orderBy(desc(tutoringSessions.startedAt))
    .limit(20);
  return rows.some((r) => r.id !== currentSessionId && parseSessionState(r.state).childTurns > 0);
}

/**
 * Les dernières séances (avant celle-ci) : jour, notion choisie, objectifs pratiqués avec les
 * exercices faits et réussis du premier coup.
 */
export async function recentSessions(db: Database, childId: string, currentSessionId: string, limit = 3): Promise<RecentSession[]> {
  const rows = await db
    .select({ id: tutoringSessions.id, startedAt: tutoringSessions.startedAt, state: tutoringSessions.state })
    .from(tutoringSessions)
    .where(eq(tutoringSessions.childId, childId))
    .orderBy(desc(tutoringSessions.startedAt))
    .limit(limit * 4);
  const sessions = rows
    .filter((r) => r.id !== currentSessionId)
    .map((r) => ({ id: r.id, startedAt: r.startedAt, state: parseSessionState(r.state) }))
    .filter((r) => r.state.childTurns > 0)
    .slice(0, limit);
  if (sessions.length === 0) return [];
  const practice = await db
    .select({ sessionId: exercises.sessionId, objectif: exercises.objectiveId, exerciseId: exercises.id, correct: attempts.correct })
    .from(exercises)
    .leftJoin(attempts, and(eq(attempts.exerciseId, exercises.id), eq(attempts.attemptNumber, 1)))
    .where(inArray(exercises.sessionId, sessions.map((s) => s.id)))
    .orderBy(asc(exercises.createdAt));
  return sessions.map((s) => {
    const pratique: RecentSession["pratique"] = [];
    for (const p of practice.filter((x) => x.sessionId === s.id && x.correct !== null)) {
      let entry = pratique.find((e) => e.objectif === p.objectif);
      if (entry === undefined) {
        entry = { objectif: p.objectif, exercices: 0, premierCoup: 0 };
        pratique.push(entry);
      }
      entry.exercices += 1;
      if (p.correct === true) entry.premierCoup += 1;
    }
    return { day: quebecDate(s.startedAt), focus: s.state.focus, pratique };
  });
}
