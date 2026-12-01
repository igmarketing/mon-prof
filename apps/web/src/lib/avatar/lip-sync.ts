import type { VisemeCue } from "@/lib/speech/types";

/** Les 5 voyelles de bouche d'un modèle VRM. */
export const MOUTH_KEYS = ["aa", "ih", "ou", "ee", "oh"] as const;
export type MouthKey = (typeof MOUTH_KEYS)[number];
export type MouthShape = Record<MouthKey, number>;

export const CLOSED_MOUTH: MouthShape = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };

function shape(partial: Partial<MouthShape>): MouthShape {
  return { ...CLOSED_MOUTH, ...partial };
}

/**
 * Correspondance des 22 visèmes Azure (0 à 21) vers les voyelles VRM.
 * Référence Azure : 0 silence, 1 æ ə ʌ, 2 ɑ, 3 ɔ, 4 ɛ ʊ, 5 ɝ, 6 j i ɪ, 7 w u, 8 o,
 * 9 aʊ, 10 ɔɪ, 11 aɪ, 12 h, 13 ɹ, 14 l, 15 s z, 16 ʃ tʃ dʒ ʒ, 17 ð, 18 f v,
 * 19 d t n θ, 20 k g ŋ, 21 p b m.
 */
export const AZURE_VISEME_TO_MOUTH: readonly MouthShape[] = [
  shape({}), // 0 silence
  shape({ aa: 0.5, ee: 0.2 }), // 1 æ ə ʌ
  shape({ aa: 1 }), // 2 ɑ
  shape({ oh: 0.9 }), // 3 ɔ
  shape({ ee: 0.6, aa: 0.2 }), // 4 ɛ ʊ
  shape({ oh: 0.4, ee: 0.2 }), // 5 ɝ
  shape({ ih: 0.8 }), // 6 j i ɪ
  shape({ ou: 0.9 }), // 7 w u
  shape({ oh: 1 }), // 8 o
  shape({ aa: 0.7, ou: 0.3 }), // 9 aʊ
  shape({ oh: 0.7, ih: 0.2 }), // 10 ɔɪ
  shape({ aa: 0.7, ih: 0.2 }), // 11 aɪ
  shape({ aa: 0.3 }), // 12 h
  shape({ ou: 0.4 }), // 13 ɹ
  shape({ aa: 0.3, ih: 0.2 }), // 14 l
  shape({ ih: 0.5 }), // 15 s z
  shape({ ou: 0.5 }), // 16 ʃ tʃ dʒ ʒ
  shape({ ih: 0.3, aa: 0.2 }), // 17 ð
  shape({ ih: 0.3 }), // 18 f v
  shape({ ih: 0.3, aa: 0.2 }), // 19 d t n θ
  shape({ aa: 0.3, ih: 0.2 }), // 20 k g ŋ
  shape({}), // 21 p b m (lèvres fermées)
];

/** Visème actif à l'instant `tMs` (le dernier qui a commencé). Les repères sont triés. */
export function visemeAt(cues: readonly VisemeCue[], tMs: number): number {
  let lo = 0;
  let hi = cues.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cue = cues[mid];
    if (cue !== undefined && cue.t <= tMs) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found === -1 ? 0 : (cues[found]?.id ?? 0);
}

/** Forme de bouche visée à l'instant `tMs`, avec un facteur d'ouverture global. */
export function mouthTargetAt(
  cues: readonly VisemeCue[],
  tMs: number,
  intensity = 0.85,
): MouthShape {
  const base = AZURE_VISEME_TO_MOUTH[visemeAt(cues, tMs)] ?? CLOSED_MOUTH;
  return scale(base, intensity);
}

/** Repli sans visèmes : ouverture estimée à partir du volume (RMS de 0 à 1). */
export function mouthFromVolume(rms: number, intensity = 0.85): MouthShape {
  const open = Math.min(1, Math.max(0, (rms - 0.015) * 9));
  return scale({ ...CLOSED_MOUTH, aa: open * 0.8, oh: open * 0.2 }, intensity);
}

function scale(mouth: MouthShape, factor: number): MouthShape {
  return {
    aa: mouth.aa * factor,
    ih: mouth.ih * factor,
    ou: mouth.ou * factor,
    ee: mouth.ee * factor,
    oh: mouth.oh * factor,
  };
}

/**
 * Lissage : la bouche s'approche de la cible avec une constante de temps
 * de montée (ouverture) et de descente (fermeture), en ms.
 */
export function smoothMouth(
  current: MouthShape,
  target: MouthShape,
  dtMs: number,
  riseMs = 55,
  fallMs = 80,
): MouthShape {
  const next = { ...current };
  for (const key of MOUTH_KEYS) {
    const tau = target[key] > current[key] ? riseMs : fallMs;
    const k = 1 - Math.exp(-Math.max(0, dtMs) / tau);
    next[key] = current[key] + (target[key] - current[key]) * k;
  }
  return next;
}

/** Index du mot en cours de prononciation, ou -1 avant le premier mot. */
export function wordIndexAt(words: readonly { t: number }[], tMs: number): number {
  let index = -1;
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (word !== undefined && word.t <= tMs) {
      index = i;
    } else {
      break;
    }
  }
  return index;
}
