import { normalizeText } from "./state";

/**
 * Du texte du modèle à la voix : balises de geste et d'émotion retirées (envoyées à
 * l'avatar), puis découpage en phrases au fil du flux pour synthétiser chaque phrase
 * sans attendre la fin (docs/ia-modeles.md, « Ce que le prof dit vs ce qu'il affiche »).
 */

export const EMOTIONS = ["joie", "calme", "surprise", "tristesse"] as const;
export type Emotion = (typeof EMOTIONS)[number];
export const GESTURES = ["saluer", "pointer", "pouce", "reflechir", "applaudir", "tape_main"] as const;
export type Gesture = (typeof GESTURES)[number];

/**
 * Indication placée dans la phrase : émotion ou geste de l'avatar, ou `<etape/>` (phase 4,
 * étape 4) : au mot qui suit, le visuel du tableau montre son étape suivante.
 */
export type AvatarCue = { kind: "emotion"; name: Emotion } | { kind: "geste"; name: Gesture } | { kind: "etape" };

const STEP_TAG = /^<\s*[ée]tape\s*\/?\s*>$/iu;

const TAG = /^<\s*(emotion|geste)\s+nom\s*=\s*["'“”«]?\s*([\p{L}_ -]+?)\s*["'“”»]?\s*\/?\s*>$/iu;

/** Balise connue → indication pour l'avatar ; toute autre balise est ignorée. */
export function parseCue(tag: string): AvatarCue | null {
  if (STEP_TAG.test(tag)) return { kind: "etape" };
  const m = TAG.exec(tag);
  if (m === null) return null;
  const kind = normalizeText(m[1] ?? "");
  const name = normalizeText(m[2] ?? "").replace(/[ -]+/g, "_");
  if (kind === "emotion" && (EMOTIONS as readonly string[]).includes(name)) {
    return { kind: "emotion", name: name as Emotion };
  }
  if (kind === "geste" && (GESTURES as readonly string[]).includes(name)) {
    return { kind: "geste", name: name as Gesture };
  }
  return null;
}

export type TagPart = { type: "text"; text: string } | { type: "cue"; cue: AvatarCue };

/** Longueur maximale d'une balise : au-delà, le « < » est du texte ordinaire. */
const MAX_TAG_LENGTH = 80;

/** Retire les balises du flux de texte, même coupées entre deux morceaux. */
export class TagStripper {
  private pending = "";

  push(delta: string): TagPart[] {
    const out: TagPart[] = [];
    const s = this.pending + delta;
    this.pending = "";
    let text = "";
    let i = 0;
    while (i < s.length) {
      const lt = s.indexOf("<", i);
      if (lt === -1) {
        text += s.slice(i);
        break;
      }
      text += s.slice(i, lt);
      const next = s[lt + 1];
      if (next === undefined) {
        this.pending = s.slice(lt);
        break;
      }
      // « 3 < 5 » : pas une balise.
      if (!/[\p{L}/]/u.test(next)) {
        text += "<";
        i = lt + 1;
        continue;
      }
      const gt = s.indexOf(">", lt);
      if (gt === -1 || gt - lt > MAX_TAG_LENGTH) {
        if (gt === -1 && s.length - lt <= MAX_TAG_LENGTH) {
          this.pending = s.slice(lt);
          break;
        }
        text += "<";
        i = lt + 1;
        continue;
      }
      if (text !== "") {
        out.push({ type: "text", text });
        text = "";
      }
      const cue = parseCue(s.slice(lt, gt + 1));
      if (cue !== null) out.push({ type: "cue", cue });
      i = gt + 1;
    }
    if (text !== "") out.push({ type: "text", text });
    return out;
  }

  /** Fin du flux : une balise inachevée est jetée (on ne veut pas l'entendre). */
  flush(): TagPart[] {
    const rest = this.pending;
    this.pending = "";
    if (rest === "" || /^<[\p{L}/]/u.test(rest)) return [];
    return [{ type: "text", text: rest }];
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

/** Fin de phrase : ponctuation finale (et guillemets fermants) suivie d'un espace, ou saut de ligne. */
const BOUNDARY = /[.!?…]+[»"”')\]]*\s+|\n+/g;

/**
 * Découpe le texte en phrases au fur et à mesure qu'il arrive.
 * @param minChars une phrase plus courte est regroupée avec la suivante (ex. « Bravo ! »).
 */
export class SentenceSplitter {
  private buffer = "";

  constructor(private readonly minChars = 12) {}

  push(delta: string): string[] {
    this.buffer += delta;
    const { sentences, rest } = splitSentences(this.buffer, this.minChars);
    this.buffer = this.buffer.slice(rest);
    return sentences.map((s) => s.text);
  }

  flush(): string[] {
    const rest = cleanForSpeech(this.buffer);
    this.buffer = "";
    return rest === "" ? [] : [rest];
  }
}

interface SentenceSlice {
  start: number;
  end: number;
  text: string;
}

/** Phrases complètes de `buffer` ; `rest` = début du texte pas encore utilisé. */
function splitSentences(buffer: string, minChars: number): { sentences: SentenceSlice[]; rest: number } {
  const sentences: SentenceSlice[] = [];
  let start = 0;
  const boundary = new RegExp(BOUNDARY.source, "g");
  let match: RegExpExecArray | null;
  while ((match = boundary.exec(buffer)) !== null) {
    const end = match.index + match[0].length;
    const candidate = cleanForSpeech(buffer.slice(start, end));
    if (candidate.length >= minChars) {
      sentences.push({ start, end, text: candidate });
      start = end;
    } else if (candidate.length === 0) {
      start = end;
    }
  }
  return { sentences, rest: start };
}

/** Une indication pour l'avatar, à un endroit de la phrase (index dans le texte dit). */
export interface PlacedCue {
  cue: AvatarCue;
  at: number;
}

export interface SpokenChunk {
  text: string;
  cues: PlacedCue[];
}

export interface SpokenStreamOutput {
  /** Texte à afficher (sans balises). */
  display: string;
  /** Phrases complètes, prêtes pour la synthèse. */
  sentences: SpokenChunk[];
  /** Balises arrivées après la dernière phrase (rare) : à jouer tout de suite. */
  looseCues: AvatarCue[];
}

/** Balises retirées + découpage en phrases, chaque balise rattachée à sa phrase. */
export class SpokenTextStream {
  private readonly tags = new TagStripper();
  private buffer = "";
  private cues: { cue: AvatarCue; offset: number }[] = [];

  constructor(private readonly minChars = 12) {}

  push(delta: string): SpokenStreamOutput {
    return this.absorb(this.tags.push(delta), false);
  }

  flush(): SpokenStreamOutput {
    return this.absorb(this.tags.flush(), true);
  }

  private absorb(parts: TagPart[], final: boolean): SpokenStreamOutput {
    let display = "";
    for (const part of parts) {
      if (part.type === "text") {
        this.buffer += part.text;
        display += part.text;
      } else {
        this.cues.push({ cue: part.cue, offset: this.buffer.length });
      }
    }
    const { sentences, rest } = splitSentences(this.buffer, this.minChars);
    const chunks = sentences.map((s) => this.chunk(s));
    let consumed = rest;
    if (final) {
      const text = cleanForSpeech(this.buffer.slice(rest));
      if (text !== "") chunks.push(this.chunk({ start: rest, end: this.buffer.length, text }));
      consumed = this.buffer.length;
    }
    this.buffer = this.buffer.slice(consumed);
    this.cues = this.cues.map((c) => ({ ...c, offset: c.offset - consumed }));
    let looseCues: AvatarCue[] = [];
    if (final) {
      looseCues = this.cues.map((c) => c.cue);
      this.cues = [];
    }
    return { display, sentences: chunks, looseCues };
  }

  private chunk(slice: SentenceSlice): SpokenChunk {
    const mine = this.cues.filter((c) => c.offset < slice.end);
    this.cues = this.cues.filter((c) => c.offset >= slice.end);
    return {
      text: slice.text,
      cues: mine.map((c) => ({
        cue: c.cue,
        at: Math.min(
          slice.text.length,
          cleanForSpeech(this.buffer.slice(slice.start, Math.max(slice.start, c.offset))).length,
        ),
      })),
    };
  }
}
