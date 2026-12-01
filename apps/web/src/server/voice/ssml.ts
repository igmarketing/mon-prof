import type { WordCue } from "@/lib/speech/types";

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Voix HD (Dragon HD) : le débit SSML n'y est pas pris en charge. */
export function isHdVoice(voice: string): boolean {
  return voice.includes(":DragonHD");
}

/**
 * SSML d'une phrase. Débit appliqué par Azure pour les voix standard ;
 * pour une voix HD, le navigateur ralentit la lecture (voir `playbackRateFor`).
 * Courte pause après une question, pour laisser le temps de réfléchir.
 */
export function buildSsml(text: string, voice: string, ratePercent: number): string {
  let body = escapeXml(text);
  if (!isHdVoice(voice) && ratePercent !== 0) {
    const sign = ratePercent > 0 ? "+" : "";
    body = `<prosody rate="${sign}${ratePercent}%">${body}</prosody>`;
  }
  if (/\?\s*$/.test(text)) {
    body += '<break time="300ms"/>';
  }
  return (
    '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" ' +
    'xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="fr-CA">' +
    `<voice name="${escapeXml(voice)}">${body}</voice></speak>`
  );
}

export function playbackRateFor(voice: string, ratePercent: number): number {
  return isHdVoice(voice) ? Math.max(0.5, 1 + ratePercent / 100) : 1;
}

/** Normalise pour comparer : minuscules et apostrophe droite. */
function normalize(text: string): string {
  return text.toLocaleLowerCase("fr-CA").replace(/[’‘`]/g, "'");
}

/**
 * Retrouve la position de chaque mot prononcé dans le texte de la phrase,
 * pour surligner les sous-titres au fil de la voix.
 */
export function alignWords(
  text: string,
  words: readonly { t: number; d: number; text: string }[],
): WordCue[] {
  const haystack = normalize(text);
  let cursor = 0;
  return words.map((word) => {
    const needle = normalize(word.text);
    const found = needle === "" ? -1 : haystack.indexOf(needle, cursor);
    if (found === -1) {
      return { ...word, start: -1, end: -1 };
    }
    cursor = found + needle.length;
    return { ...word, start: found, end: found + needle.length };
  });
}
