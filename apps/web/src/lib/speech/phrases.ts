/** Mots utiles d'un texte (indice) pour la liste de phrases d'Azure. */
export function phrasesFromHint(hint: string, max = 40): string[] {
  const words = hint
    .toLocaleLowerCase("fr-CA")
    .split(/[^\p{L}\p{N}'’-]+/u)
    .map((w) => w.replace(/^['’-]+|['’-]+$/g, ""))
    .filter((w) => w.length >= 4);
  return [...new Set(words)].slice(0, max);
}
