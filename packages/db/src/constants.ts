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
