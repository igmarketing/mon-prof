/**
 * Découpe le texte du modèle en phrases au fur et à mesure qu'il arrive,
 * pour envoyer chaque phrase à la synthèse vocale sans attendre la fin.
 */
export class SentenceSplitter {
  private buffer = "";

  /** @param minChars une phrase plus courte est regroupée avec la suivante (ex. « Bravo ! »). */
  constructor(private readonly minChars = 12) {}

  push(delta: string): string[] {
    this.buffer += delta;
    const sentences: string[] = [];
    let start = 0;
    // Fin de phrase : ponctuation finale (et guillemets fermants) suivie d'un espace, ou saut de ligne.
    const boundary = /[.!?…]+[»"”')\]]*\s+|\n+/g;
    let match: RegExpExecArray | null;
    while ((match = boundary.exec(this.buffer)) !== null) {
      const end = match.index + match[0].length;
      const candidate = cleanForSpeech(this.buffer.slice(start, end));
      if (candidate.length >= this.minChars) {
        sentences.push(candidate);
        start = end;
      } else if (candidate.length === 0) {
        start = end;
      }
    }
    this.buffer = this.buffer.slice(start);
    return sentences;
  }

  flush(): string[] {
    const rest = cleanForSpeech(this.buffer);
    this.buffer = "";
    return rest === "" ? [] : [rest];
  }
}

/** Retire la mise en forme Markdown et les puces : on ne veut pas les entendre. */
export function cleanForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, "")
    .replace(/^#+\s*/gm, "")
    .replace(/[*_`~#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
