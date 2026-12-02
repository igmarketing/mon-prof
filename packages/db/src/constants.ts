/**
 * Valeurs permises des énumérations de la base. Sans dépendance à Drizzle :
 * utilisables aussi dans le navigateur (formulaires).
 */

export const USER_ROLES = ["admin", "parent"] as const;

export const CHILD_SEXES = ["female", "male"] as const;
export type ChildSex = (typeof CHILD_SEXES)[number];

/** Avatars du prof (voir docs/voix-avatar.md). */
export const TUTOR_AVATARS = ["femme", "homme"] as const;
export type TutorAvatar = (typeof TUTOR_AVATARS)[number];

export const VOICE_SPEEDS = ["slower", "normal", "faster"] as const;
export const TEXT_SIZES = ["normal", "large", "xlarge"] as const;

/** Préférences d'affichage et de voix de l'enfant (validées par Zod dans l'app). */
export interface ChildPreferences {
  /** Mode calme : moins d'animations et de sons. */
  calmMode: boolean;
  voiceSpeed: (typeof VOICE_SPEEDS)[number];
  textSize: (typeof TEXT_SIZES)[number];
  /** Espacement des lettres augmenté. */
  wideLetterSpacing: boolean;
}

export const DEFAULT_CHILD_PREFERENCES: ChildPreferences = {
  calmMode: false,
  voiceSpeed: "normal",
  textSize: "normal",
  wideLetterSpacing: false,
};

/** Types de tâches IA, chacune avec son modèle et son effort (docs/ia-modeles.md). */
export const AI_TASKS = ["conversation", "generation", "correction", "bilan"] as const;
export type AiTask = (typeof AI_TASKS)[number];

/** Matières couvertes (identifiants du programme : docs/programme-scolaire.md). */
export const SUBJECTS = ["francais", "mathematique"] as const;
export type Subject = (typeof SUBJECTS)[number];

/** Événements d'une séance avec le prof (docs/architecture.md). */
export const SESSION_EVENT_KINDS = ["enfant", "prof", "outil", "observation"] as const;
export type SessionEventKind = (typeof SESSION_EVENT_KINDS)[number];

/**
 * Motifs d'une alerte au parent : sujets sensibles signalés par le prof, contenu
 * inapproprié répété et notions d'examen sans objectif du programme (ajoutés par le code).
 */
export const PARENT_ALERT_REASONS = [
  "tristesse",
  "peur",
  "intimidation",
  "quelqu_un_lui_fait_du_mal",
  "sante",
  "autre",
  "contenu_inapproprie_repete",
  "notion_hors_programme",
] as const;
export type ParentAlertReason = (typeof PARENT_ALERT_REASONS)[number];

/** Par où l'enfant a répondu à un exercice. */
export const ANSWER_CHANNELS = ["pave", "ecrit", "voix"] as const;
export type AnswerChannel = (typeof ANSWER_CHANNELS)[number];

/**
 * Ce que l'enfant (ou son parent) dit de l'école, noté à l'ouverture de la séance : ce qu'il
 * voit en classe en ce moment, ce qui est difficile pour lui, ce qui va bien.
 */
export const SCHOOL_NOTE_KINDS = ["en_classe", "difficulte", "facile"] as const;
export type SchoolNoteKind = (typeof SCHOOL_NOTE_KINDS)[number];
