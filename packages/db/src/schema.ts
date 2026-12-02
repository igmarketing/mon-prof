import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  AI_TASKS,
  ANSWER_CHANNELS,
  CHILD_SEXES,
  type ChildPreferences,
  DEFAULT_CHILD_PREFERENCES,
  PARENT_ALERT_REASONS,
  SCHOOL_NOTE_KINDS,
  SESSION_EVENT_KINDS,
  SUBJECTS,
  TUTOR_AVATARS,
  TUTOR_CHARACTERS,
  USER_ROLES,
} from "./constants";

export * from "./constants";

/**
 * Schéma de la base de l'app (voir docs/architecture.md, « Modèle de données »).
 * Phase 2 : comptes, sessions, profils enfants, années scolaires et réglages.
 * Phase 4 : séances avec le prof, alertes au parent, examens annoncés.
 * Les conversations, alertes et observations sont des données d'enfants : en base
 * seulement, jamais dans les journaux ni dans le dépôt.
 */

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

// ---------------------------------------------------------------------------
// Comptes parents et sessions
// ---------------------------------------------------------------------------

export const userRole = pgEnum("user_role", USER_ROLES);

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Toujours en minuscules (comparaison sans tenir compte de la casse). */
    username: text("username").notNull().unique(),
    /** Hachage Argon2id (format PHC). */
    passwordHash: text("password_hash").notNull(),
    role: userRole("role").notNull().default("parent"),
    /** Vrai après `pnpm admin:reset-password` : le mot de passe temporaire doit être changé. */
    mustChangePassword: boolean("must_change_password").notNull().default(false),
    passwordChangedAt: timestamp("password_changed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check("users_username_lowercase", sql`${t.username} = lower(${t.username})`)],
);

/**
 * Jeton d'installation à usage unique (seulement tant qu'aucun compte n'existe).
 * On garde son empreinte SHA-256, jamais le jeton lui-même.
 */
export const installTokens = pgTable("install_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  createdAt: createdAt(),
});

// ---------------------------------------------------------------------------
// Profils enfants
// ---------------------------------------------------------------------------

export const childSex = pgEnum("child_sex", CHILD_SEXES);

export const tutorAvatar = pgEnum("tutor_avatar", TUTOR_AVATARS);

export const tutorCharacter = pgEnum("tutor_character", TUTOR_CHARACTERS);

export const children = pgTable(
  "children",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firstName: text("first_name").notNull(),
    /** Pour les accords grammaticaux du prof. */
    sex: childSex("sex").notNull(),
    birthDate: date("birth_date", { mode: "string" }).notNull(),
    /**
     * Parcours scolaire : années reprises (0 = maternelle, 1 à 6 = 1re à 6e année).
     * Le prof en tient compte sans jamais en parler à l'enfant.
     */
    repeatedGrades: smallint("repeated_grades")
      .array()
      .notNull()
      .default(sql`'{}'::smallint[]`),
    adhd: boolean("adhd").notNull().default(true),
    sessionMinutes: smallint("session_minutes").notNull().default(20),
    breakEveryMinutes: smallint("break_every_minutes").notNull().default(8),
    /** Pauses bouge pendant la séance ; le parent peut les désactiver (2 décembre 2026). */
    moveBreaks: boolean("move_breaks").notNull().default(true),
    helps: text("helps"),
    discourages: text("discourages"),
    interests: text("interests"),
    /** Voix et accords du prof ; suit toujours le prof choisi (`tutorCharacter`). */
    tutorAvatar: tutorAvatar("tutor_avatar").notNull(),
    /** Le prof choisi par l'enfant parmi les six (docs/voix-avatar.md). */
    tutorCharacter: tutorCharacter("tutor_character").notNull(),
    /** Nom du prof : celui du personnage choisi (`TUTOR_CHARACTER_INFO`). */
    tutorName: text("tutor_name").notNull(),
    /** NIP à 4 chiffres optionnel, haché avec Argon2id. */
    pinHash: text("pin_hash"),
    preferences: jsonb("preferences")
      .$type<ChildPreferences>()
      .notNull()
      .default(DEFAULT_CHILD_PREFERENCES),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("children_session_minutes_range", sql`${t.sessionMinutes} between 10 and 60`),
    check("children_break_every_range", sql`${t.breakEveryMinutes} between 3 and 30`),
  ],
);

/**
 * Une année scolaire d'un enfant : niveau, année civile (ex. 2026-2027),
 * versions du programme par matière (phase 3). Une seule année active par enfant.
 */
export const schoolYears = pgTable(
  "school_years",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    childId: uuid("child_id")
      .notNull()
      .references(() => children.id, { onDelete: "cascade" }),
    grade: smallint("grade").notNull(),
    /** Ex. « 2026-2027 ». */
    label: text("label").notNull(),
    active: boolean("active").notNull().default(true),
    /** Version du programme par matière (ex. { francais: "2026" }), remplie à la phase 3. */
    curriculumVersions: jsonb("curriculum_versions")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("school_years_grade_range", sql`${t.grade} between 1 and 6`),
    check("school_years_label_format", sql`${t.label} ~ '^[0-9]{4}-[0-9]{4}$'`),
    uniqueIndex("school_years_child_label_idx").on(t.childId, t.label),
    uniqueIndex("school_years_one_active_idx").on(t.childId).where(sql`${t.active}`),
  ],
);

/**
 * Sessions de connexion. L'identifiant est l'empreinte SHA-256 du jeton du témoin :
 * une fuite de la base ne permet pas d'ouvrir une session.
 */
export const authSessions = pgTable(
  "auth_sessions",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    /** 30 jours glissants. */
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    /** Dernière saisie du mot de passe : l'espace parent la redemande après 10 minutes. */
    parentVerifiedAt: timestamp("parent_verified_at", { withTimezone: true }),
    /** Profil enfant ouvert sur cet appareil. */
    activeChildId: uuid("active_child_id").references(() => children.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    index("auth_sessions_user_id_idx").on(t.userId),
    index("auth_sessions_expires_at_idx").on(t.expiresAt),
  ],
);

// ---------------------------------------------------------------------------
// Réglages
// ---------------------------------------------------------------------------

export const aiTask = pgEnum("ai_task", AI_TASKS);

/**
 * Modèle et effort par tâche. `model` à `null` = modèle par défaut (désigné par son nom
 * affiché dans le code de l'app, jamais par un identifiant codé en dur).
 */
export const aiTaskSettings = pgTable("ai_task_settings", {
  task: aiTask("task").primaryKey(),
  model: text("model"),
  effort: text("effort").notNull(),
  /** Mode rapide (« Fast ») si le modèle en offre un. */
  fast: boolean("fast").notNull(),
  updatedAt: updatedAt(),
});

/** Autres réglages globaux (voix, reconnaissance vocale…), validés par Zod dans l'app. */
export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: updatedAt(),
});

// ---------------------------------------------------------------------------
// Séances avec le prof (phase 4)
// ---------------------------------------------------------------------------

export const subject = pgEnum("subject", SUBJECTS);
export const sessionEventKind = pgEnum("session_event_kind", SESSION_EVENT_KINDS);
export const parentAlertReason = pgEnum("parent_alert_reason", PARENT_ALERT_REASONS);

/** Une séance avec le prof. `state` : compteurs et notion en cours, tenus par le code. */
export const tutoringSessions = pgTable(
  "tutoring_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    childId: uuid("child_id")
      .notNull()
      .references(() => children.id, { onDelete: "cascade" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    /** Validé par Zod dans packages/tutor (`SessionState`). */
    state: jsonb("state").notNull(),
    /**
     * Ce que le prof sait de l'enfant pour cette séance (modèles mentaux et souvenirs lus dans
     * Hindsight), validé par Zod (`SessionMemory`). À part de `state` : la mémoire se complète en
     * arrière-plan sans écraser l'état du tour.
     */
    memory: jsonb("memory"),
    /** Séance envoyée à la mémoire narrative (Hindsight, phase 5) ; null = pas encore. */
    memoryRetainedAt: timestamp("memory_retained_at", { withTimezone: true }),
    /** Envois à la mémoire ratés (Hindsight injoignable) : on arrête de réessayer après quelques-uns. */
    memoryAttempts: smallint("memory_attempts").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("tutoring_sessions_child_started_idx").on(t.childId, t.startedAt)],
);

/**
 * Ce qui se passe pendant une séance, dans l'ordre (`seq`) : messages de l'enfant et du prof,
 * appels d'outils, observations pour la mémoire.
 */
export const sessionEvents = pgTable(
  "session_events",
  {
    seq: bigint("seq", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => tutoringSessions.id, { onDelete: "cascade" }),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    kind: sessionEventKind("kind").notNull(),
    /** Texte dit (enfant ou prof) ou observation. */
    text: text("text"),
    /** Détails d'un outil (nom, résultat) ; jamais de photo. */
    data: jsonb("data"),
  },
  (t) => [index("session_events_session_seq_idx").on(t.sessionId, t.seq)],
);

/** Alerte visible dans l'espace parent (sujet sensible, contenu inapproprié répété, notion hors programme). */
export const parentAlerts = pgTable(
  "parent_alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    childId: uuid("child_id")
      .notNull()
      .references(() => children.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references(() => tutoringSessions.id, { onDelete: "set null" }),
    reason: parentAlertReason("reason").notNull(),
    summary: text("summary").notNull(),
    createdAt: createdAt(),
    /** Le parent l'a lue. */
    seenAt: timestamp("seen_at", { withTimezone: true }),
  },
  (t) => [index("parent_alerts_child_created_idx").on(t.childId, t.createdAt)],
);

/**
 * Examen annoncé par l'enfant ou le parent. Les objectifs sont des identifiants du programme
 * validé de l'année, vérifiés par le code. Un nouvel examen le même jour dans la même matière
 * remplace l'ancien.
 */
export const exams = pgTable(
  "exams",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    childId: uuid("child_id")
      .notNull()
      .references(() => children.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references(() => tutoringSessions.id, { onDelete: "set null" }),
    subject: subject("subject").notNull(),
    examDate: date("exam_date", { mode: "string" }).notNull(),
    description: text("description").notNull(),
    objectiveIds: text("objective_ids")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    unmatchedNotions: text("unmatched_notions")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("exams_child_date_subject_idx").on(t.childId, t.examDate, t.subject)],
);

// ---------------------------------------------------------------------------
// Exercices et tentatives (phase 4, étape 2)
// ---------------------------------------------------------------------------

export const answerChannel = pgEnum("answer_channel", ANSWER_CHANNELS);

/**
 * Exercice généré par le code (packages/exercises). La graine et le niveau suffisent à
 * le régénérer à l'identique ; l'énoncé et la bonne réponse sont gardés pour le parent.
 */
export const exercises = pgTable(
  "exercises",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    childId: uuid("child_id")
      .notNull()
      .references(() => children.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references(() => tutoringSessions.id, { onDelete: "set null" }),
    /** Année scolaire de l'exercice (phase 5) : la maîtrise se compte par année. */
    schoolYearId: uuid("school_year_id").references(() => schoolYears.id, { onDelete: "set null" }),
    objectiveId: text("objective_id").notNull(),
    family: text("family").notNull(),
    level: smallint("level").notNull(),
    seed: integer("seed").notNull(),
    theme: text("theme"),
    statement: text("statement").notNull(),
    answer: text("answer").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check("exercises_level_range", sql`${t.level} between 1 and 3`),
    index("exercises_child_created_idx").on(t.childId, t.createdAt),
  ],
);

/** Réponse de l'enfant à un exercice, vérifiée par le code. Base des faits de progrès. */
export const attempts = pgTable(
  "attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    childId: uuid("child_id")
      .notNull()
      .references(() => children.id, { onDelete: "cascade" }),
    answer: text("answer").notNull(),
    correct: boolean("correct").notNull(),
    /** 1 = premier essai de l'exercice. */
    attemptNumber: smallint("attempt_number").notNull(),
    channel: answerChannel("channel").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("attempts_child_created_idx").on(t.childId, t.createdAt)],
);

/**
 * Mini-examens (phase 4, étape 6) : 5 questions générées et corrigées par le code, un essai
 * chacune, sans chronomètre. Une ligne par mini-examen terminé ; le parent voit le détail par
 * notion dans « Suivi » (l'enfant, lui, voit ses réussites, jamais une note).
 */
export const miniExams = pgTable(
  "mini_exams",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    childId: uuid("child_id")
      .notNull()
      .references(() => children.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references(() => tutoringSessions.id, { onDelete: "set null" }),
    /** Examen annoncé que ce mini-examen prépare, s'il y en a un. */
    examId: uuid("exam_id").references(() => exams.id, { onDelete: "set null" }),
    objectiveIds: text("objective_ids")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Questions dans l'ordre : objectif, niveau, juste ou non. */
    results: jsonb("results").notNull(),
    successes: smallint("successes").notNull(),
    total: smallint("total").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check("mini_exams_successes_range", sql`${t.successes} between 0 and ${t.total}`),
    index("mini_exams_child_created_idx").on(t.childId, t.createdAt),
  ],
);

// ---------------------------------------------------------------------------
// Maîtrise des objectifs (phase 5)
// ---------------------------------------------------------------------------

/**
 * Maîtrise d'un objectif du programme, par enfant et par année scolaire : état FSRS recalculé
 * par le code en rejouant les réponses vérifiées (packages/tutor/src/mastery.ts). Jamais déduite
 * par l'IA. Une ligne par objectif pratiqué ; « non vue » = pas de ligne.
 */
export const mastery = pgTable(
  "mastery",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    childId: uuid("child_id")
      .notNull()
      .references(() => children.id, { onDelete: "cascade" }),
    schoolYearId: uuid("school_year_id")
      .notNull()
      .references(() => schoolYears.id, { onDelete: "cascade" }),
    objectiveId: text("objective_id").notNull(),
    /** Prochaine révision. */
    due: timestamp("due", { withTimezone: true }).notNull(),
    /** Jours avant que la probabilité de s'en souvenir passe sous 90 %. */
    stability: doublePrecision("stability").notNull(),
    difficulty: doublePrecision("difficulty").notNull(),
    /** État FSRS (0 nouvelle, 1 apprentissage, 2 révision, 3 réapprentissage). */
    state: smallint("state").notNull(),
    reps: integer("reps").notNull(),
    lapses: integer("lapses").notNull(),
    lastReview: timestamp("last_review", { withTimezone: true }),
    /** Jour de la dernière révision au Québec. */
    lastReviewDay: date("last_review_day", { mode: "string" }),
    /** Note de la dernière révision (1 Again, 2 Hard, 3 Good). */
    lastRating: smallint("last_rating"),
    previousStability: doublePrecision("previous_stability"),
    attempts: integer("attempts").notNull(),
    successes: integer("successes").notNull(),
    lastPracticedAt: timestamp("last_practiced_at", { withTimezone: true }),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("mastery_child_year_objective_idx").on(t.childId, t.schoolYearId, t.objectiveId),
    index("mastery_child_year_due_idx").on(t.childId, t.schoolYearId, t.due),
  ],
);

// ---------------------------------------------------------------------------
// Ce que l'enfant dit de l'école (ouverture guidée, 2 décembre 2026)
// ---------------------------------------------------------------------------

export const schoolNoteKind = pgEnum("school_note_kind", SCHOOL_NOTE_KINDS);

/**
 * Ce que l'enfant (ou son parent) dit de l'école : ce qu'il voit en classe en ce moment, ce qui
 * est difficile pour lui, ce qui va bien. Noté par le prof à l'ouverture de la séance (boutons ou
 * outil `noter_ecole`) ; la plus récente par sorte et par matière compte. Les thèmes et les
 * objectifs sont vérifiés par le code dans le programme validé de l'année. Ce n'est pas la
 * maîtrise (calculée par le code) : c'est ce que l'enfant en dit.
 */
export const schoolNotes = pgTable(
  "school_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    childId: uuid("child_id")
      .notNull()
      .references(() => children.id, { onDelete: "cascade" }),
    schoolYearId: uuid("school_year_id").references(() => schoolYears.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references(() => tutoringSessions.id, { onDelete: "set null" }),
    kind: schoolNoteKind("kind").notNull(),
    subject: subject("subject").notNull(),
    /** Thèmes de l'année (packages/curriculum/src/themes.ts) ; vide = « je sais pas ». */
    themeIds: text("theme_ids")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    objectiveIds: text("objective_ids")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Ses mots, courts (« on fait l'imparfait »). */
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("school_notes_child_created_idx").on(t.childId, t.createdAt)],
);
