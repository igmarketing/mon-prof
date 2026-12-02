/**
 * Visage du prof illustré : quels morceaux (yeux, bouche) montrer pour chaque expression,
 * pour chaque son de la voix (visèmes Azure) et pour chaque balise du modèle.
 * Règles sans DOM : testées à part (docs/voix-avatar.md).
 */

/** Variantes des yeux (avec les sourcils et les lunettes). « base » = le portrait tel quel. */
export const EYE_VARIANTS = ["base", "fermes", "mi", "rieurs", "surpris", "doux", "haut", "clin"] as const;
export type EyeVariant = (typeof EYE_VARIANTS)[number];

/** Variantes de la bouche. « base » = bouche fermée, léger sourire. */
export const MOUTH_VARIANTS = ["base", "a", "e", "i", "o", "u", "f", "sourire"] as const;
export type MouthVariant = (typeof MOUTH_VARIANTS)[number];

export const EXPRESSION_NAMES = [
  "neutre",
  "joie",
  "bravo",
  "rire",
  "surprise",
  "reflexion",
  "ecoute",
  "encourage",
  "clin_oeil",
  "empathie",
  "calme",
] as const;
export type ExpressionName = (typeof EXPRESSION_NAMES)[number];

/** Mouvement du buste qui accompagne l'expression. */
export type Motion = "aucun" | "sautille" | "rit" | "hoche" | "penche";

export interface Expression {
  eyes: EyeVariant;
  /** Bouche quand le prof se tait ; en parlant, les sons la remplacent. */
  mouth: MouthVariant;
  /** Inclinaison du buste (degrés, + = vers la droite de l'écran). */
  tilt: number;
  motion: Motion;
  /** Les yeux peuvent cligner (pas quand ils sont déjà fermés ou très expressifs). */
  blinks: boolean;
}

export const EXPRESSIONS: Record<ExpressionName, Expression> = {
  neutre: { eyes: "base", mouth: "base", tilt: 0, motion: "aucun", blinks: true },
  joie: { eyes: "base", mouth: "sourire", tilt: -1, motion: "aucun", blinks: true },
  bravo: { eyes: "rieurs", mouth: "sourire", tilt: 1.5, motion: "sautille", blinks: false },
  rire: { eyes: "rieurs", mouth: "sourire", tilt: -1.5, motion: "rit", blinks: false },
  surprise: { eyes: "surpris", mouth: "o", tilt: 0, motion: "aucun", blinks: false },
  reflexion: { eyes: "haut", mouth: "base", tilt: -1.5, motion: "aucun", blinks: false },
  ecoute: { eyes: "base", mouth: "base", tilt: 2, motion: "hoche", blinks: true },
  encourage: { eyes: "doux", mouth: "sourire", tilt: 1.5, motion: "hoche", blinks: false },
  clin_oeil: { eyes: "clin", mouth: "sourire", tilt: 2, motion: "aucun", blinks: false },
  empathie: { eyes: "doux", mouth: "base", tilt: 2.5, motion: "penche", blinks: false },
  calme: { eyes: "mi", mouth: "base", tilt: -0.5, motion: "aucun", blinks: false },
};

export const EXPRESSION_LABELS: Record<ExpressionName, string> = {
  neutre: "Chaleureux",
  joie: "Joie",
  bravo: "Bravo !",
  rire: "Rire",
  surprise: "Surprise",
  reflexion: "Réflexion",
  ecoute: "Écoute",
  encourage: "Encourage",
  clin_oeil: "Clin d'œil",
  empathie: "Empathie",
  calme: "Calme",
};

/**
 * Bouche de chaque visème Azure (0 à 21).
 * 0 silence, 1 æ ə ʌ, 2 ɑ, 3 ɔ, 4 ɛ ʊ, 5 ɝ, 6 j i ɪ, 7 w u, 8 o, 9 aʊ, 10 ɔɪ, 11 aɪ,
 * 12 h, 13 ɹ, 14 l, 15 s z, 16 ʃ tʃ dʒ ʒ, 17 ð, 18 f v, 19 d t n θ, 20 k g ŋ, 21 p b m.
 */
export const VISEME_MOUTH: readonly MouthVariant[] = [
  "base",
  "e",
  "a",
  "o",
  "e",
  "e",
  "i",
  "u",
  "o",
  "a",
  "o",
  "a",
  "e",
  "u",
  "e",
  "i",
  "u",
  "i",
  "f",
  "i",
  "e",
  "base",
];

export function visemeMouth(id: number): MouthVariant {
  return VISEME_MOUTH[id] ?? "base";
}

/** Repli sans visèmes (voix de secours) : la bouche suit le volume. */
export function volumeMouth(level: number): MouthVariant {
  if (level < 0.02) return "base";
  if (level < 0.05) return "e";
  if (level < 0.09) return "o";
  return "a";
}

/** Balises du modèle (`<emotion nom="…"/>`, `<geste nom="…"/>`) → expression passagère. */
export const CUE_EXPRESSION: Record<string, ExpressionName> = {
  "emotion:joie": "joie",
  // « calme » (yeux mi-clos) est réservé à la pause : en parlant, ça ferait un air endormi.
  "emotion:calme": "ecoute",
  "emotion:surprise": "surprise",
  "emotion:tristesse": "empathie",
  "geste:saluer": "joie",
  "geste:pouce": "bravo",
  "geste:applaudir": "bravo",
  "geste:tape_main": "bravo",
  "geste:pointer": "encourage",
  "geste:reflechir": "reflexion",
};

export function cueExpression(kind: string, name: string): ExpressionName | null {
  return CUE_EXPRESSION[`${kind}:${name}`] ?? null;
}

/**
 * Réactions décidées par le code (jamais par le modèle) : le visage réagit tout de suite
 * à ce qui se passe, avant même que le prof parle.
 */
export const REACTIONS = {
  /** Réponse vérifiée juste. */
  juste: "bravo",
  /** Réponse vérifiée, pas encore juste : on encourage, jamais de tristesse. */
  presque: "encourage",
  /** L'enfant dit que ça ne va pas fort (météo de l'humeur). */
  humeurBasse: "empathie",
  /** L'enfant dit que ça va super. */
  humeurHaute: "joie",
} as const satisfies Record<string, ExpressionName>;

/** Expression de fond selon ce que fait la séance. */
export type StageMode = "repos" | "ecoute" | "reflexion" | "pause";

export const MODE_EXPRESSION: Record<StageMode, ExpressionName> = {
  repos: "neutre",
  ecoute: "ecoute",
  reflexion: "reflexion",
  pause: "calme",
};

/** Durée d'une expression passagère (s) : courte, puis retour au fond. */
export const EXPRESSION_HOLD_S: Partial<Record<ExpressionName, number>> = {
  bravo: 1.8,
  rire: 1.6,
  surprise: 1.2,
  clin_oeil: 0.9,
  joie: 1.6,
  encourage: 1.6,
  empathie: 2.4,
};

/**
 * Ce qu'on montre à un instant : l'expression donne les yeux et la bouche au repos ;
 * pendant la parole, le son remplace la bouche (sauf pendant les silences, où la bouche
 * de l'expression revient) ; un clignement remplace les yeux s'ils peuvent cligner.
 */
export function faceAt(
  expression: Expression,
  speaking: MouthVariant | null,
  blink: "ouverts" | "mi" | "fermes",
): { eyes: EyeVariant; mouth: MouthVariant } {
  let eyes = expression.eyes;
  if (expression.blinks && blink !== "ouverts") {
    eyes = blink === "mi" ? "mi" : "fermes";
  }
  const mouth = speaking === null || speaking === "base" ? (speaking === null ? expression.mouth : "base") : speaking;
  return { eyes, mouth };
}
