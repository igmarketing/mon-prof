import type { Grade } from "@mon-prof/curriculum";
import { normalizeText } from "./state";

/**
 * Fiche de l'enfant (couche 7) : ce que le prof doit savoir avant chaque échange.
 * Construite à l'exécution à partir du profil ; jamais écrite dans un fichier ni un journal.
 */
export interface ChildSheet {
  firstName: string;
  sex: "female" | "male";
  /** Âge en années (pour le vocabulaire), jamais mentionné à l'enfant. */
  ageYears: number | null;
  /** Année scolaire active (ex. « 4e »), ou null si aucune. */
  grade: Grade | null;
  tutorName: string;
  tutorAvatar: "femme" | "homme";
  adhd: boolean;
  sessionMinutes: number;
  /** Minutes de travail entre deux pauses bouge. */
  breakEveryMinutes: number;
  /** Pauses bouge activées par le parent. */
  moveBreaks: boolean;
  /** Années reprises (0 = maternelle, 1 à 6 = 1re à 6e année). */
  repeatedGrades: number[];
  helps: string | null;
  discourages: string | null;
  interests: string | null;
}

const MAX_FREE_TEXT = 600;

function freeText(value: string | null): string | null {
  const trimmed = value?.replace(/\s+/g, " ").trim() ?? "";
  if (trimmed === "") return null;
  return trimmed.length > MAX_FREE_TEXT ? `${trimmed.slice(0, MAX_FREE_TEXT)}…` : trimmed;
}

/**
 * Motif d'expression régulière du prénom, à chercher dans un texte passé par `normalizeText`
 * (sans accents ni majuscules ; « Jean-Éloi » et « Jean Éloi » se valent). Null si vide.
 */
export function firstNamePattern(firstName: string): string | null {
  const words = normalizeText(firstName)
    .split(/[\s'-]+/)
    .filter((w) => w !== "")
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return words.length === 0 ? null : `(?<![\\p{L}\\p{N}])${words.join("[\\s'-]+")}(?![\\p{L}\\p{N}])`;
}

/** Nombre de fois où le prénom revient dans un texte. Sert à le garder pour les moments qui comptent. */
export function firstNameMentions(text: string, firstName: string): number {
  const pattern = firstNamePattern(firstName);
  if (pattern === null) return 0;
  return [...normalizeText(text).matchAll(new RegExp(pattern, "gu"))].length;
}

export function gradeLabel(grade: number): string {
  if (grade === 0) return "maternelle";
  return grade === 1 ? "1re année" : `${grade}e année`;
}

/** Âge en années révolues à une date donnée (AAAA-MM-JJ). */
export function ageOn(birthDate: string, today: string): number | null {
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (b === null || t === null) return null;
  let age = Number(t[1]) - Number(b[1]);
  if (Number(t[2]) < Number(b[2]) || (Number(t[2]) === Number(b[2]) && Number(t[3]) < Number(b[3]))) {
    age -= 1;
  }
  return age >= 0 && age < 30 ? age : null;
}

const CYCLE: Record<Grade, string> = {
  "1re": "1er cycle",
  "2e": "1er cycle",
  "3e": "2e cycle",
  "4e": "2e cycle",
  "5e": "3e cycle",
  "6e": "3e cycle",
};

/** Texte de la fiche, pour un message `developer`. */
export function renderChildSheet(child: ChildSheet): string {
  const girl = child.sex === "female";
  const lines = [
    "# Fiche de l'enfant",
    "",
    `- Prénom : ${child.firstName}. ${
      girl
        ? "C'est une fille : accorde au féminin (« Tu es prête ? »)."
        : "C'est un garçon : accorde au masculin (« Tu es prêt ? »)."
    }`,
    child.ageYears !== null ? `- Âge : ${child.ageYears} ans. Ne le mentionne jamais.` : null,
    child.grade !== null
      ? `- Année scolaire : ${child.grade} année du primaire (${CYCLE[child.grade]}).`
      : "- Année scolaire : pas encore indiquée par le parent. Ne propose pas d'objectif du programme.",
    `- Ton nom : ${child.tutorName}. ${
      child.tutorAvatar === "femme"
        ? "Tu es une prof : quand tu parles de toi, accorde au féminin (« Je suis contente »)."
        : "Tu es un prof : quand tu parles de toi, accorde au masculin (« Je suis content »)."
    }`,
    child.adhd ? "- TDAH : oui." : "- TDAH : non indiqué. Garde quand même les mêmes règles.",
    `- Séance visée : environ ${child.sessionMinutes} minutes. ${
      child.moveBreaks
        ? `Pause bouge après environ ${child.breakEveryMinutes} minutes de travail (l'accueil ne compte pas) : l'état du moment te dit quand.`
        : "Pauses bouge : désactivées par le parent. N'en propose jamais."
    }`,
    child.repeatedGrades.length > 0
      ? `- Parcours : a repris ${child.repeatedGrades.map((g) => `sa ${gradeLabel(g)}`).join(" et ")}. Prends-le en compte (plus de consolidation, plus d'encouragements), mais n'en parle jamais.`
      : null,
  ];
  const helps = freeText(child.helps);
  const discourages = freeText(child.discourages);
  const interests = freeText(child.interests);
  if (helps !== null) lines.push(`- Ce qui l'aide (selon son parent) : ${helps}`);
  if (discourages !== null) {
    lines.push(`- Ce qui ${girl ? "la" : "le"} décourage (selon son parent) : ${discourages}`);
  }
  if (interests !== null) lines.push(`- Ses intérêts : ${interests}`);
  return lines.filter((l) => l !== null).join("\n");
}
