import { daysBetween, formatDateFr } from "./calendar";
import { type MasteryEntry, masteryLevel } from "./mastery";
import type { AttemptRecord } from "./progress";
import type { Matiere } from "./state";

/**
 * Où en est l'enfant (demande du parent, 2 décembre 2026 : « le prof doit comprendre où
 * l'enfant a de la difficulté, et se concentrer là-dessus ») : ce que le code observe dans
 * les réponses vérifiées, ce que l'enfant dit de l'école, ce qu'on a fait aux dernières
 * séances. Tout est calculé par le code ; le modèle s'en sert pour proposer, jamais pour
 * déclarer une maîtrise.
 */

// ---------------------------------------------------------------------------
// Forces et difficultés observées
// ---------------------------------------------------------------------------

/** Exercices (premiers essais) qu'il faut sur un objectif avant d'en tirer une conclusion. */
export const MIN_EXERCISES_FOR_INSIGHT = 3;

export interface ObjectiveInsight {
  objectif: string;
  titre: string;
  /** Exercices faits (30 derniers jours) et réussis du premier coup. */
  exercices: number;
  premierCoup: number;
  /** Dernier jour de pratique (AAAA-MM-JJ). */
  dernierJour: string | null;
}

export interface LearnerInsights {
  difficiles: ObjectiveInsight[];
  reussis: ObjectiveInsight[];
}

/**
 * Difficile : au moins 3 exercices et moins de la moitié réussis du premier coup, ou une notion
 * oubliée deux fois (FSRS) encore en apprentissage. Réussit bien : au moins 3 exercices et 80 %
 * du premier coup, ou une notion consolidée ou maîtrisée.
 */
export function learnerInsights(
  attempts: readonly AttemptRecord[],
  entries: readonly MasteryEntry[],
  now: Date,
  titleOf: (objectif: string) => string,
  max = 5,
): LearnerInsights {
  const stats = new Map<string, ObjectiveInsight>();
  const statOf = (objectif: string) => {
    let s = stats.get(objectif);
    if (s === undefined) {
      s = { objectif, titre: titleOf(objectif), exercices: 0, premierCoup: 0, dernierJour: null };
      stats.set(objectif, s);
    }
    return s;
  };
  for (const a of attempts) {
    if (!a.firstTry) continue;
    const s = statOf(a.objectif);
    s.exercices += 1;
    if (a.correct) s.premierCoup += 1;
    if (s.dernierJour === null || a.day > s.dernierJour) s.dernierJour = a.day;
  }
  const masteryOf = new Map(entries.map((e) => [e.objectif, e]));
  const difficiles: ObjectiveInsight[] = [];
  const reussis: ObjectiveInsight[] = [];
  const seen = new Set<string>([...stats.keys(), ...masteryOf.keys()]);
  for (const objectif of seen) {
    const s = stats.get(objectif) ?? statOf(objectif);
    const entry = masteryOf.get(objectif);
    const level = entry === undefined ? "non_vue" : masteryLevel(entry.card, now);
    const rate = s.exercices === 0 ? null : s.premierCoup / s.exercices;
    const forgotten = entry !== undefined && entry.card.lapses >= 2 && level === "apprentissage";
    if ((s.exercices >= MIN_EXERCISES_FOR_INSIGHT && rate !== null && rate < 0.5) || forgotten) {
      difficiles.push(s);
    } else if (
      (s.exercices >= MIN_EXERCISES_FOR_INSIGHT && rate !== null && rate >= 0.8) ||
      level === "consolidation" ||
      level === "maitrisee"
    ) {
      reussis.push(s);
    }
  }
  const byRate = (a: ObjectiveInsight, b: ObjectiveInsight) =>
    a.premierCoup / Math.max(1, a.exercices) - b.premierCoup / Math.max(1, b.exercices) || b.exercices - a.exercices;
  return {
    difficiles: difficiles.sort(byRate).slice(0, max),
    reussis: reussis.sort((a, b) => byRate(b, a)).slice(0, max),
  };
}

function scoreText(s: ObjectiveInsight): string {
  return s.exercices === 0 ? "notion oubliée plus d'une fois" : `${s.premierCoup} sur ${s.exercices} du premier coup`;
}

export function renderInsights(insights: LearnerInsights): string[] {
  const lines = ["", "# Forces et difficultés (observées par le code dans ses réponses, 30 derniers jours)", ""];
  if (insights.difficiles.length === 0 && insights.reussis.length === 0) {
    lines.push("Pas encore assez d'exercices pour le dire. Ne devine pas : demande-lui ce qui est difficile.");
    return lines;
  }
  lines.push(
    insights.difficiles.length === 0
      ? "- Difficile : rien de net pour l'instant."
      : "- Difficile (à retravailler en priorité, doucement, avec des visuels) :",
    ...insights.difficiles.map((s) => `  - [${s.objectif}] ${s.titre} : ${scoreText(s)}`),
    insights.reussis.length === 0 ? "- Réussit bien : rien de net pour l'instant." : "- Réussit bien (bon pour un réchauffement ou un défi) :",
    ...insights.reussis.map((s) => `  - [${s.objectif}] ${s.titre}${s.exercices > 0 ? ` : ${scoreText(s)}` : " : consolidée"}`),
  );
  return lines;
}

// ---------------------------------------------------------------------------
// Ce que l'enfant dit de l'école
// ---------------------------------------------------------------------------

export type SchoolNoteKind = "en_classe" | "difficulte" | "facile";

export interface SchoolNote {
  kind: SchoolNoteKind;
  matiere: Matiere;
  /** Thèmes de l'année ; vide = « je sais pas » ou « rien de difficile ». */
  themes: string[];
  objectifs: string[];
  note: string | null;
  /** Jour où il l'a dit (AAAA-MM-JJ). */
  day: string;
}

/** Au-delà, on lui redemande ce qu'il fait en classe. */
export const EN_CLASSE_FRESH_DAYS = 10;
/** Au-delà, on lui redemande ce qui est difficile. */
export const DIFFICULTY_FRESH_DAYS = 14;

/** La note la plus récente d'une sorte et d'une matière (les notes arrivent les plus récentes d'abord). */
export function latestNote(notes: readonly SchoolNote[], kind: SchoolNoteKind, matiere: Matiere): SchoolNote | null {
  return notes.find((n) => n.kind === kind && n.matiere === matiere) ?? null;
}

export function isFresh(note: SchoolNote | null, today: string, days: number): boolean {
  return note !== null && daysBetween(note.day, today) <= days;
}

const MATIERE_COURTE: Record<Matiere, string> = { mathematique: "maths", francais: "français" };

function ago(day: string, today: string): string {
  const days = daysBetween(day, today);
  if (days <= 0) return "aujourd'hui";
  if (days === 1) return "hier";
  return `il y a ${days} jours`;
}

/** Section « Ce que l'école fait », d'après ce que l'enfant a dit. */
export function renderSchoolNotes(notes: readonly SchoolNote[], today: string, themeLabel: (id: string) => string): string[] {
  const lines = ["", "# Ce qu'il fait à l'école (dit par l'enfant ; ne devine jamais le reste)", ""];
  for (const matiere of ["mathematique", "francais"] as const) {
    const enClasse = latestNote(notes, "en_classe", matiere);
    const label = MATIERE_COURTE[matiere];
    if (enClasse === null) {
      lines.push(`- En classe en ${label} : inconnu (à demander).`);
    } else {
      const what = enClasse.themes.length > 0 ? enClasse.themes.map(themeLabel).join(", ") : "il ne savait pas";
      const stale = !isFresh(enClasse, today, EN_CLASSE_FRESH_DAYS) ? " ; c'est vieux, à redemander" : "";
      lines.push(`- En classe en ${label} : ${what}${enClasse.note !== null ? ` (« ${enClasse.note} »)` : ""}, dit ${ago(enClasse.day, today)}${stale}.`);
    }
  }
  const feelings = notes.filter((n) => n.kind !== "en_classe" && daysBetween(n.day, today) <= 45);
  const difficult = feelings.filter((n) => n.kind === "difficulte" && n.themes.length > 0);
  const easy = feelings.filter((n) => n.kind === "facile" && n.themes.length > 0);
  lines.push(
    difficult.length === 0
      ? "- Ce qu'il trouve difficile : rien de dit récemment."
      : `- Ce qu'il trouve difficile (ses mots) : ${difficult
          .slice(0, 4)
          .map((n) => `${n.themes.map(themeLabel).join(", ")}${n.note !== null ? ` (« ${n.note} »)` : ""}, ${ago(n.day, today)}`)
          .join(" ; ")}.`,
  );
  if (easy.length > 0) {
    lines.push(`- Ce qui va bien pour lui (ses mots) : ${easy.slice(0, 3).map((n) => `${n.themes.map(themeLabel).join(", ")}, ${ago(n.day, today)}`).join(" ; ")}.`);
  }
  return lines;
}

// ---------------------------------------------------------------------------
// Dernières séances
// ---------------------------------------------------------------------------

export interface RecentSession {
  /** Jour de la séance (AAAA-MM-JJ). */
  day: string;
  /** Notion choisie (objectifs), s'il y en avait une. */
  focus: { matiere: Matiere; objectifs: string[] } | null;
  /** Objectifs pratiqués, avec les exercices faits et réussis du premier coup. */
  pratique: { objectif: string; exercices: number; premierCoup: number }[];
}

export function renderRecentSessions(sessions: readonly RecentSession[], today: string, titleOf: (objectif: string) => string): string[] {
  const lines = ["", "# Dernières séances", ""];
  if (sessions.length === 0) {
    lines.push("Aucune : c'est sa première séance avec toi.");
    return lines;
  }
  for (const s of sessions.slice(0, 3)) {
    const when = `${formatDateFr(s.day)} (${ago(s.day, today)})`;
    const practiced = s.pratique.map((p) => `${titleOf(p.objectif)} : ${p.premierCoup} sur ${p.exercices} du premier coup`);
    const focus = s.focus === null ? [] : s.focus.objectifs.filter((o) => !s.pratique.some((p) => p.objectif === o)).slice(0, 2).map(titleOf);
    const what = [...practiced, ...focus.map((t) => `${t} (expliqué, sans exercice)`)];
    lines.push(`- ${when} : ${what.length > 0 ? what.join(" ; ") : "pas d'exercice fait"}.`);
  }
  return lines;
}
