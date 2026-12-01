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
}

/** Événements envoyés par le serveur pendant un tour de parole (flux SSE). */
export type TurnEvent =
  | { type: "status"; phase: "thinking" | "speaking" }
  | { type: "delta"; text: string }
  | { type: "sentence"; sentence: SpokenSentence }
  | { type: "done"; text: string; metrics: TurnMetrics }
  | { type: "error"; code: string; message: string };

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
}
