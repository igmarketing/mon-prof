import type { VisemeCue } from "@/lib/speech/types";

/**
 * Ce que fait la bouche du prof à un instant : le visème Azure en cours (0 à 21), ou,
 * sans visèmes (voix de secours), le volume de l'audio (RMS de 0 à 1).
 */
export type MouthFrame = { kind: "viseme"; id: number } | { kind: "volume"; level: number };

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
