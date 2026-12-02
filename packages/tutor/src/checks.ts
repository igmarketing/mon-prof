import { firstNameMentions, firstNamePattern } from "./child";
import { parseCue, TagStripper } from "./speech";
import { normalizeText } from "./state";

/**
 * Vérifications automatiques du texte du prof (docs/prof-personnalite.md, « Scénarios
 * d'essai ») : phrases interdites, longueur des phrases, faux « bravo », notation écrite,
 * termes de France, balises inconnues, prénom répété ou précédé de « enfant ». Le ton, lui, est jugé par une grille et par le parent.
 */

export interface TextIssue {
  rule:
    | "phrase_interdite"
    | "phrase_trop_longue"
    | "reponse_trop_longue"
    | "faux_bravo"
    | "terme_de_france"
    | "notation_ecrite"
    | "mise_en_forme"
    | "balise_inconnue"
    | "prenom_repete"
    | "appel_enfant";
  detail: string;
}

export const MAX_WORDS_PER_SENTENCE = 15;
export const MAX_SENTENCES = 4;

/** Expressions interdites (comparées sans accents ni majuscules). */
const FORBIDDEN: { pattern: RegExp; label: string }[] = [
  { pattern: /\bc'est (?:tres |super |vraiment )?facile\b/, label: "« c'est facile »" },
  { pattern: /\bc'est (?:tres |super |vraiment )?simple\b/, label: "« c'est simple »" },
  { pattern: /\bc'est de base\b/, label: "« c'est de base »" },
  { pattern: /\btu devrais (?:deja )?(?:le )?savoir\b/, label: "« tu devrais savoir ça »" },
  { pattern: /\bmauvaise reponse\b/, label: "« mauvaise réponse »" },
  { pattern: /(?:^|[.!?]\s+)(?:c'est )?faux\s*[.!]/, label: "« Faux »" },
  { pattern: /^non\s*[.!]/, label: "« Non » sec" },
  { pattern: /\ba ton age\b|\bpour ton age\b|\bde ton age\b/, label: "mention de l'âge" },
  { pattern: /\bles autres (?:enfants|eleves|amis de ta classe)\b|\bcomme les autres\b/, label: "comparaison" },
  { pattern: /\bredoubl|\brepris ton annee\b|\bdoubl(?:e|er) ton annee\b/, label: "mention d'une année reprise" },
];

const FRANCE_TERMS: { pattern: RegExp; label: string }[] = [
  { pattern: /\bce[12]\b|\bcm[12]\b|\bcp\b/, label: "classe de France (CE2, CM1…)" },
  { pattern: /\beuros?\b/, label: "euros" },
  { pattern: /\bcollege\b/, label: "« collège »" },
  { pattern: /\bpetit[- ]dejeuner\b/, label: "« petit-déjeuner »" },
];

const PRAISE_FOR_RIGHT_ANSWER =
  /\b(?:bravo|bien joue|excellent|parfait|exactement|bonne reponse|c'est ca|c'est exact|c'est juste|tu as raison)\b/;

/** Retire les balises de geste et d'émotion ; rend aussi les balises inconnues. */
function stripTags(text: string): { clean: string; unknownTags: string[] } {
  const unknownTags = [...text.matchAll(/<[^<>]{1,80}>/g)]
    .map((m) => m[0])
    .filter((tag) => /^<[\p{L}/]/u.test(tag) && parseCue(tag) === null);
  const stripper = new TagStripper();
  const parts = [...stripper.push(text), ...stripper.flush()];
  const clean = parts.map((p) => (p.type === "text" ? p.text : "")).join("");
  return { clean, unknownTags };
}

/** Phrases du texte dit (ponctuation finale ou saut de ligne). */
export function sentencesOf(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => /[\p{L}\p{N}]/u.test(s));
}

/** Mots d'une phrase (« l'enfant » et « est-ce » comptent pour un mot). */
export function wordCount(sentence: string): number {
  return sentence.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** « Mon enfant », « …, enfant ! » : le prof ne l'appelle pas ainsi (comparé sans accents). */
const CALLED_CHILD = /\bmon (?:cher |cheres? )?enfant\b|,\s*(?:mon )?enfant\s*(?:[.!?,]|$)/;

export function checkTutorText(
  text: string,
  options: { afterWrongAnswer?: boolean; firstName?: string } = {},
): TextIssue[] {
  const issues: TextIssue[] = [];
  const { clean, unknownTags } = stripTags(text);
  for (const tag of unknownTags) issues.push({ rule: "balise_inconnue", detail: tag });

  const normalized = normalizeText(clean).trim();
  for (const f of FORBIDDEN) {
    if (f.pattern.test(normalized)) issues.push({ rule: "phrase_interdite", detail: f.label });
  }
  for (const f of FRANCE_TERMS) {
    if (f.pattern.test(normalized)) issues.push({ rule: "terme_de_france", detail: f.label });
  }
  const name = options.firstName === undefined ? null : firstNamePattern(options.firstName);
  if (options.firstName !== undefined && name !== null) {
    const mentions = firstNameMentions(clean, options.firstName);
    if (mentions > 1) issues.push({ rule: "prenom_repete", detail: `prénom dit ${mentions} fois dans la même réponse` });
    if (new RegExp(`(?<![\\p{L}])(?:enfant|eleve)[\\s,]+${name}`, "u").test(normalized)) {
      issues.push({ rule: "appel_enfant", detail: "« enfant » devant son prénom" });
    }
  }
  if (CALLED_CHILD.test(normalized)) issues.push({ rule: "appel_enfant", detail: "l'appelle « enfant »" });
  if (options.afterWrongAnswer) {
    const match = PRAISE_FOR_RIGHT_ANSWER.exec(normalized);
    if (match !== null) issues.push({ rule: "faux_bravo", detail: `« ${match[0]} » après une réponse fausse` });
  }

  const sentences = sentencesOf(clean);
  for (const s of sentences) {
    const n = wordCount(s);
    if (n > MAX_WORDS_PER_SENTENCE) issues.push({ rule: "phrase_trop_longue", detail: `${n} mots : « ${s} »` });
  }
  if (sentences.length > MAX_SENTENCES) {
    issues.push({ rule: "reponse_trop_longue", detail: `${sentences.length} phrases` });
  }

  if (/\d\s*\/\s*\d/.test(clean)) issues.push({ rule: "notation_ecrite", detail: "fraction écrite (3/4)" });
  if (/\$/.test(clean)) issues.push({ rule: "notation_ecrite", detail: "symbole $" });
  if (/\d\s*h\s*\d{2}\b/.test(clean)) issues.push({ rule: "notation_ecrite", detail: "heure écrite (14 h 30)" });
  if (/\*\*|__|`|^\s*#|^\s*[-•]\s/m.test(clean)) issues.push({ rule: "mise_en_forme", detail: "Markdown ou puces" });
  if (/\p{Extended_Pictographic}/u.test(clean)) issues.push({ rule: "mise_en_forme", detail: "émoji" });
  return issues;
}
