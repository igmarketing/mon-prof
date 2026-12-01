import type { AvatarCue, Humeur, PlacedCue, PlanStep, ToolEvent } from "@mon-prof/tutor";

/** Plan de séance montré à l'enfant (phase 4, étape 5) : étapes, étoiles, semaine, humeur. */
export interface PlanView {
  etapes: { id: PlanStep; titre: string; icone: string; faite: boolean; courante: boolean }[];
  etoiles: number;
  humeur: Humeur | null;
  /** Lundi à dimanche : une étoile les jours pratiqués (rien ne se perd). */
  semaine: { jour: string; date: string; pratique: boolean; aujourdhui: boolean }[];
}

/** Types partagés entre le serveur (synthèse) et le navigateur (lecture, bouche, sous-titres). */

/** Position de bouche Azure (identifiant 0 à 21) à un instant de l'audio, en ms. */
export interface VisemeCue {
  t: number;
  id: number;
}

/** Un mot prononcé : début et durée dans l'audio (ms), position dans le texte de la phrase. */
export interface WordCue {
  t: number;
  d: number;
  text: string;
  /** Index du premier caractère dans la phrase, ou -1 si introuvable. */
  start: number;
  end: number;
}

/** Une phrase synthétisée, prête à jouer. */
export interface SpokenSentence {
  index: number;
  text: string;
  /** Audio MP3 encodé en base64. */
  audioBase64: string;
  mime: "audio/mpeg";
  visemes: VisemeCue[];
  words: WordCue[];
  durationMs: number;
  /** Vitesse de lecture dans le navigateur (voix HD : le débit SSML n'est pas pris en charge). */
  playbackRate: number;
  /** Temps de synthèse Azure pour cette phrase. */
  ttsMs: number;
  /** Gestes et émotions de l'avatar, à leur place dans la phrase (balises du prof). */
  cues?: PlacedCue[];
}

/** Événements envoyés par le serveur pendant un tour de parole (flux SSE). */
export type TurnEvent =
  | { type: "status"; phase: "thinking" | "speaking" }
  | { type: "delta"; text: string }
  | { type: "sentence"; sentence: SpokenSentence }
  | { type: "done"; text: string; metrics: TurnMetrics }
  | { type: "error"; code: string; message: string }
  /** Prof (phase 4) : séance ouverte ou reprise. */
  | { type: "session"; sessionId: string }
  /** Prof : un outil a été exécuté par le code (aucun contenu sensible). */
  | { type: "tool"; name: string; ok: boolean; event: ToolEvent }
  /** Prof : geste ou émotion arrivé après la dernière phrase. */
  | { type: "cue"; cue: AvatarCue }
  /** Prof : réponse à l'exercice vérifiée par le code (rétroaction immédiate à l'écran). */
  | { type: "verification"; exerciseId: string; statut: "juste" | "faux"; lu: string | null; tentative: number }
  /** Prof : plan de séance (au début et à la fin de chaque tour). */
  | { type: "plan"; plan: PlanView };

export interface TurnMetrics {
  model: string;
  effort: string;
  /** Niveau de service utilisé (ex. `priority` = mode rapide), ou `null`. */
  serviceTier: string | null;
  voice: string;
  /** Délai entre la requête et le premier mot du modèle. */
  firstTokenMs: number | null;
  /** Délai entre la requête et la fin de la réponse du modèle. */
  modelTotalMs: number;
  /** Délai entre la requête et la première phrase prête à jouer (audio inclus). */
  firstAudioMs: number | null;
  sentences: number;
  characters: number;
  /** Prof : appels au modèle dans le tour (plus d'un si des outils ont rappelé le modèle). */
  modelCalls?: number;
  toolCalls?: number;
}
