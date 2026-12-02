import { formatNumber, toHundredths } from "@mon-prof/visuals";

/**
 * Réponses attendues et vérification déterministe (docs/ia-modeles.md, « Garde-fous ») :
 * le code lit la réponse de l'enfant (pavé, clavier ou voix transcrite) et décide.
 * Les nombres sont comparés en centièmes entiers : aucune erreur d'arrondi.
 */

export type ExpectedAnswer =
  /** Nombre naturel ou décimal (jusqu'aux centièmes), en centièmes entiers. */
  | { kind: "nombre"; centiemes: number }
  /** Fraction ; `equivalentes` : 2/4 accepté pour 1/2. */
  | { kind: "fraction"; num: number; den: number; equivalentes: boolean }
  /** Choix parmi des boutons ; `valeurs` : valeur numérique de chaque option (pour la voix). */
  | { kind: "choix"; options: string[]; correct: number; valeurs?: (number | null)[] }
  /** Mot ou forme écrite (français) ; plusieurs graphies acceptées (ex. graphie rectifiée). */
  | { kind: "mot"; attendus: string[] }
  /**
   * Plusieurs éléments à toucher parmi `elements` (ex. les mots qui reçoivent l'accord). Quand
   * plusieurs réponses sont justes (2 côtés parallèles d'un rectangle), `alternatives` les donne.
   */
  | { kind: "ensemble"; elements: string[]; attendus: number[]; alternatives?: number[][] };

/** Réponse d'un type que le code reconnaît : une erreur fréquente, détectée par le calcul. */
export interface KnownError {
  /** Réponse numérique reconnue (en centièmes)… */
  centiemes?: number;
  /** …ou réponse écrite reconnue (français, comparée sans tenir compte de la casse). */
  texte?: string;
  remarque: string;
}

export interface CheckResult {
  statut: "juste" | "faux" | "illisible";
  /** Ce que le code a compris, en notation québécoise (null si illisible). */
  lu: string | null;
  /** Erreur reconnue (ex. « retenue oubliée »), pour aider le prof à choisir son indice. */
  remarque: string | null;
}

// ---------------------------------------------------------------------------
// Lecture des nombres
// ---------------------------------------------------------------------------

function normalize(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[’‘`´]/g, "'")
    .replace(/ | /g, " ");
}

const SMALL: Record<string, number> = {
  zero: 0,
  un: 1,
  une: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  neuf: 9,
  dix: 10,
  onze: 11,
  douze: 12,
  treize: 13,
  quatorze: 14,
  quinze: 15,
  seize: 16,
  trente: 30,
  quarante: 40,
  cinquante: 50,
  soixante: 60,
  septante: 70,
  huitante: 80,
  octante: 80,
  nonante: 90,
};

const NUMBER_WORDS = new Set([...Object.keys(SMALL), "vingt", "vingts", "cent", "cents", "mille", "et"]);

/** « deux mille cinq cent trente-quatre » → 2534 ; null si un mot n'est pas un nombre. */
export function wordsToNumber(text: string): number | null {
  const words = normalize(text)
    .split(/[\s-]+/)
    .filter((w) => w !== "" && w !== "et");
  if (words.length === 0) return null;
  let total = 0;
  let current = 0;
  let previous = "";
  for (const w of words) {
    if (w in SMALL) {
      current += SMALL[w] ?? 0;
    } else if (w === "vingt" || w === "vingts") {
      // « quatre-vingt » = 80.
      if (previous === "quatre" && current % 100 === 4) current += 76;
      else current += 20;
    } else if (w === "cent" || w === "cents") {
      current = (current === 0 ? 1 : current) * 100;
    } else if (w === "mille") {
      total += (current === 0 ? 1 : current) * 1000;
      current = 0;
    } else {
      return null;
    }
    previous = w;
  }
  return total + current;
}

/** Chiffres seuls (« 12 450 », « 3,5 », « 3.5 », « 0,07 ») → centièmes ; null sinon. */
function digitsToHundredths(text: string): number | null {
  const m = /^(\d{1,3}(?: \d{3})+|\d+)(?:[,.](\d{1,2}))?$/.exec(text.trim());
  if (m === null) return null;
  const whole = Number((m[1] ?? "").replace(/ /g, ""));
  const frac = m[2] === undefined ? 0 : Number(m[2].padEnd(2, "0"));
  return whole * 100 + frac;
}

/** Partie après « virgule » dite en mots : « cinq » → 50 centièmes, « zéro cinq » → 5, « vingt-cinq » → 25. */
function decimalWords(text: string): number | null {
  const words = normalize(text).split(/[\s-]+/).filter((w) => w !== "");
  let zeros = 0;
  while (words[0] === "zero") {
    zeros += 1;
    words.shift();
  }
  if (words.length === 0) return zeros > 0 ? 0 : null;
  const value = wordsToNumber(words.join(" "));
  if (value === null) return null;
  const digits = zeros + value.toString().length;
  if (digits > 2) return null;
  return digits === 1 ? value * 10 : value;
}

/**
 * Le nombre dans une réponse (« 42 », « ça fait quarante-deux », « trois virgule cinq »,
 * « trois et demi »). S'il y en a plusieurs (« huit fois sept, cinquante-six »), le dernier.
 */
export function parseNumber(raw: string): number | null {
  const text = normalize(raw)
    .replace(/(\d)\s*([,.])\s*(\d)/g, "$1$2$3")
    .replace(/[!?;:«»"()]/g, " § ")
    .replace(/\.(?!\d)/g, " § ")
    .replace(/,(?!\d)/g, " § ");
  // Morceaux : nombres en chiffres, ou suites de mots-nombres (avec « virgule » et « et demi »).
  const tokens = text.split(/\s+/).filter((t) => t !== "");
  const runs: string[][] = [];
  let run: string[] = [];
  const isDigits = (t: string) => /^\d+(?:[,.]\d+)?$/.test(t);
  for (const t of tokens) {
    const parts = t.split("-");
    const wordy = parts.every((p) => NUMBER_WORDS.has(p) || p === "virgule" || p === "demi" || p === "demie");
    if (isDigits(t) || wordy) {
      run.push(t);
    } else if (run.length > 0) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length > 0) runs.push(run);
  for (let i = runs.length - 1; i >= 0; i--) {
    const value = parseRun(runs[i] ?? []);
    if (value !== null) return value;
  }
  return null;
}

function parseRun(tokens: string[]): number | null {
  if (tokens.length === 0) return null;
  // « 12 450 » : groupes de chiffres séparés par des espaces.
  if (tokens.every((t) => /^\d+(?:[,.]\d+)?$/.test(t))) {
    return digitsToHundredths(tokens.join(" ")) ?? digitsToHundredths(tokens.at(-1) ?? "");
  }
  const joined = tokens.join(" ");
  const half = /\s+et\s+demie?$/.exec(joined);
  const base = half ? joined.slice(0, half.index) : joined;
  const [wholePart, decimalPart] = base.split(/\s*virgule\s*/);
  const whole = digitsToHundredths(wholePart ?? "") ?? ((): number | null => {
    const w = wordsToNumber(wholePart ?? "");
    return w === null ? null : w * 100;
  })();
  if (whole === null) return null;
  let result = whole;
  if (decimalPart !== undefined) {
    const d = /^\d{1,2}$/.test(decimalPart.trim()) ? Number(decimalPart.trim().padEnd(2, "0")) : decimalWords(decimalPart);
    if (d === null) return null;
    result += d;
  }
  if (half) result += 50;
  return result;
}

// ---------------------------------------------------------------------------
// Lecture des fractions
// ---------------------------------------------------------------------------

const DENOMINATOR_WORDS: Record<string, number> = {
  demi: 2,
  demie: 2,
  demis: 2,
  demies: 2,
  tiers: 3,
  quart: 4,
  quarts: 4,
  cinquieme: 5,
  sixieme: 6,
  septieme: 7,
  huitieme: 8,
  neuvieme: 9,
  dixieme: 10,
  onzieme: 11,
  douzieme: 12,
  centieme: 100,
};

function denominatorWord(word: string): number | null {
  const w = word.replace(/s$/, "");
  return DENOMINATOR_WORDS[w] ?? DENOMINATOR_WORDS[word] ?? null;
}

/** « 3/8 », « 3 sur 8 », « trois huitièmes », « un demi », « la moitié », « deux tiers ». */
export function parseFraction(raw: string): { num: number; den: number } | null {
  const text = normalize(raw).replace(/[!?.;:«»"(),]/g, " ").replace(/\s+/g, " ").trim();
  const slash = /(\d+)\s*\/\s*(\d+)(?!.*\d+\s*\/\s*\d+)/.exec(text);
  if (slash) return { num: Number(slash[1]), den: Number(slash[2]) };
  if (/\bla moitie\b/.test(text)) return { num: 1, den: 2 };
  const sur = /([a-z0-9-]+(?: [a-z0-9-]+)*?) sur ([a-z0-9-]+(?: [a-z0-9-]+)*)$/.exec(text);
  if (sur) {
    const num = parseSmall(sur[1] ?? "");
    const den = parseSmall(sur[2] ?? "");
    if (num !== null && den !== null) return { num, den };
  }
  const words = text.split(" ");
  for (let i = words.length - 1; i >= 1; i--) {
    const den = denominatorWord(words[i] ?? "");
    if (den === null) continue;
    const num = parseSmall(words[i - 1] ?? "");
    if (num !== null) return { num, den };
  }
  return null;
}

/** Petit nombre en chiffres ou en mots, à la fin d'un bout de phrase (« c'est trois » → 3). */
function parseSmall(text: string): number | null {
  const words = text.trim().split(" ");
  for (let start = 0; start < words.length; start++) {
    const tail = words.slice(start).join(" ");
    if (/^\d+$/.test(tail)) return Number(tail);
    const value = wordsToNumber(tail);
    if (value !== null) return value;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Vérification
// ---------------------------------------------------------------------------

const SYMBOL_WORDS: [RegExp, string][] = [
  [/plus petit|inferieur|<|moins grand/, "<"],
  [/plus grand|superieur|>/, ">"],
  [/egal|pareil|meme|=/, "="],
];

const ORDINALS: [RegExp, number][] = [
  [/\b(?:le |la )?premiere?\b|\b1er\b/, 0],
  [/\b(?:le |la )?deuxieme\b|\bsecond\b/, 1],
  [/\b(?:le |la )?troisieme\b/, 2],
];

function readChoice(expected: Extract<ExpectedAnswer, { kind: "choix" }>, raw: string): number | null {
  const text = normalize(raw).trim();
  const options = expected.options.map((o) => normalize(o).trim());
  const exact = options.indexOf(text);
  if (exact !== -1) return exact;
  if (expected.valeurs !== undefined) {
    const value = parseNumber(raw);
    if (value !== null) {
      const i = expected.valeurs.findIndex((v) => v !== null && toHundredths(v) === value);
      if (i !== -1) return i;
    }
  }
  for (const [pattern, symbol] of SYMBOL_WORDS) {
    const i = options.indexOf(symbol);
    if (i !== -1 && pattern.test(text)) return i;
  }
  for (const [pattern, index] of ORDINALS) {
    if (pattern.test(text) && index < options.length) return index;
  }
  // Une seule des options dite dans la phrase (« c'est un adjectif », « je dirais une »).
  const said = options.filter((o) => o !== "" && new RegExp(`(?:^|[^\\p{L}\\d])${escapeRegExp(o)}(?:$|[^\\p{L}\\d])`, "u").test(text));
  if (said.length === 1 && said[0] !== undefined) return options.indexOf(said[0]);
  return null;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/** Vérifie la réponse de l'enfant ; `known` : erreurs fréquentes calculées par le générateur. */
// ---------------------------------------------------------------------------
// Réponses écrites (français)
// ---------------------------------------------------------------------------

/** Écriture comparable : minuscules, apostrophe droite, espaces simples, sans ponctuation autour. */
export function normalizeWord(raw: string): string {
  return raw
    .normalize("NFC")
    .toLocaleLowerCase("fr-CA")
    .replace(/[’‘`´]/g, "'")
    .replace(/[«»"!?.,;:()]/g, " ")
    .replace(/\s*'\s*/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function withoutAccents(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").normalize("NFC");
}

/** Distance d'édition (insertion, suppression, remplacement, échange de deux lettres voisines). */
function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const row = d[i] as number[];
      const prev = d[i - 1] as number[];
      row[j] = Math.min((prev[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j] ?? 0, ((d[i - 2] as number[])[j - 2] ?? 0) + 1);
      }
    }
  }
  return (d[a.length] as number[])[b.length] ?? 0;
}

/** Ce qui ne va pas dans un mot presque juste, dit simplement (pour l'indice du prof). */
export function spellingRemark(given: string, expected: string): string | null {
  if (given === expected) return null;
  if (withoutAccents(given) === withoutAccents(expected)) {
    const missing = [...withoutAccents(expected)].length === [...given].length && given === withoutAccents(given);
    return missing ? "il manque juste un accent" : "un accent n'est pas le bon ou pas à la bonne place";
  }
  const single = (w: string) => w.replace(/([a-zà-ÿ])\1/g, "$1");
  if (single(given) === single(expected)) {
    return given.length < expected.length ? "il manque une lettre double" : "une lettre est doublée en trop";
  }
  const distance = editDistance(given, expected);
  if (given.length === expected.length) {
    const diff = [...given].flatMap((c, i) => (c === expected[i] ? [] : [i]));
    const [i, j] = diff;
    if (diff.length === 2 && i !== undefined && j === i + 1 && given[i] === expected[j] && given[j] === expected[i]) {
      return "deux lettres sont inversées";
    }
  }
  if (distance === 1) {
    if (given.length < expected.length) return "il manque une lettre";
    if (given.length > expected.length) return "il y a une lettre en trop";
    return "une lettre n'est pas la bonne";
  }
  if (distance === 2 && given.length === expected.length) return "deux lettres à revoir";
  return null;
}

export function checkAnswer(expected: ExpectedAnswer, raw: string, known: readonly KnownError[] = []): CheckResult {
  if (expected.kind === "ensemble") {
    const picked = readSelection(expected.elements, raw);
    if (picked === null) return { statut: "illisible", lu: null, remarque: null };
    const lu = picked.map((i) => expected.elements[i] ?? "").join(", ");
    if ([expected.attendus, ...(expected.alternatives ?? [])].some((set) => sameSet(picked, set))) return { statut: "juste", lu, remarque: null };
    const hit = known.find((k) => k.texte !== undefined && sameSet(readSelection(expected.elements, k.texte) ?? [-1], picked));
    return { statut: "faux", lu, remarque: hit?.remarque ?? null };
  }
  if (expected.kind === "mot") {
    const given = normalizeWord(raw);
    if (given === "") return { statut: "illisible", lu: null, remarque: null };
    const accepted = expected.attendus.map(normalizeWord);
    if (accepted.includes(given)) return { statut: "juste", lu: given, remarque: null };
    const hit = known.find((k) => k.texte !== undefined && normalizeWord(k.texte) === given);
    if (hit) return { statut: "faux", lu: given, remarque: hit.remarque };
    const remarks = accepted.map((a) => spellingRemark(given, a)).filter((r): r is string => r !== null);
    return { statut: "faux", lu: given, remarque: remarks[0] ?? null };
  }
  if (expected.kind === "nombre") {
    const value = parseNumber(raw);
    if (value === null) {
      const fraction = parseFraction(raw);
      return {
        statut: "illisible",
        lu: null,
        remarque: fraction !== null ? "fraction donnée, un nombre est attendu" : null,
      };
    }
    const lu = formatNumber(value / 100);
    if (value === expected.centiemes) return { statut: "juste", lu, remarque: null };
    const hit = known.find((k) => k.centiemes === value);
    let remarque = hit?.remarque ?? null;
    if (remarque === null && value !== 0 && (value * 10 === expected.centiemes || value === expected.centiemes * 10)) {
      remarque = "virgule mal placée (dix fois trop petit ou trop grand)";
    }
    return { statut: "faux", lu, remarque };
  }
  if (expected.kind === "fraction") {
    const f = parseFraction(raw);
    if (f === null || f.den === 0) return { statut: "illisible", lu: null, remarque: null };
    const lu = `${f.num}/${f.den}`;
    const same = f.num === expected.num && f.den === expected.den;
    const equivalent = f.num * expected.den === expected.num * f.den;
    if (same || (expected.equivalentes && equivalent)) return { statut: "juste", lu, remarque: null };
    if (f.num === expected.den && f.den === expected.num) {
      return { statut: "faux", lu, remarque: "numérateur et dénominateur inversés" };
    }
    if (equivalent) return { statut: "faux", lu, remarque: "fraction équivalente, mais pas celle demandée" };
    return { statut: "faux", lu, remarque: null };
  }
  const index = readChoice(expected, raw);
  if (index === null) return { statut: "illisible", lu: null, remarque: null };
  return { statut: index === expected.correct ? "juste" : "faux", lu: expected.options[index] ?? null, remarque: null };
}

/** La bonne réponse, écrite (pour le parent, et pour le prof après deux essais ratés). */
export function answerText(expected: ExpectedAnswer): string {
  if (expected.kind === "nombre") return formatNumber(expected.centiemes / 100);
  if (expected.kind === "fraction") return `${expected.num}/${expected.den}`;
  if (expected.kind === "mot") return expected.attendus[0] ?? "";
  if (expected.kind === "ensemble") return expected.attendus.map((i) => expected.elements[i] ?? "").join(", ");
  return expected.options[expected.correct] ?? "";
}

/** Éléments nommés dans une réponse (« des, noirs », « des et noirs »), par leur position ; null si un nom est inconnu. */
export function readSelection(elements: readonly string[], raw: string): number[] | null {
  const parts = raw
    .split(/[,;]|\bet\b/)
    .map(normalizeWord)
    .filter((p) => p !== "");
  if (parts.length === 0) return null;
  const names = elements.map(normalizeWord);
  const used = new Set<number>();
  for (const part of parts) {
    const i = names.findIndex((name, j) => name === part && !used.has(j));
    if (i === -1) return null;
    used.add(i);
  }
  return [...used].sort((a, b) => a - b);
}

function sameSet(a: readonly number[], b: readonly number[]): boolean {
  const x = [...new Set(a)].sort((p, q) => p - q);
  const y = [...new Set(b)].sort((p, q) => p - q);
  return x.length === y.length && x.every((v, i) => v === y[i]);
}
