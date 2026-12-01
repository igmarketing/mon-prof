import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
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
  CHILD_SEXES,
  type ChildPreferences,
  DEFAULT_CHILD_PREFERENCES,
  TUTOR_AVATARS,
  USER_ROLES,
} from "./constants";

export * from "./constants";

/**
 * Schéma de la base de l'app (voir docs/architecture.md, « Modèle de données »).
 * Phase 2 : comptes, sessions, profils enfants, années scolaires et réglages.
 * Les tables du programme, de la maîtrise et des séances viendront aux phases suivantes.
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
    helps: text("helps"),
    discourages: text("discourages"),
    interests: text("interests"),
    tutorAvatar: tutorAvatar("tutor_avatar").notNull(),
    /** Choisi à la création, ne change plus ensuite (pour la relation). */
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
