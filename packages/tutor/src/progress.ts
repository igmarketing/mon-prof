import { daysBetween, formatDateFr } from "./calendar";

/**
 * Faits de progrès (docs/prof-personnalite.md) : calculés par le code à partir des réponses
 * vérifiées, jamais imaginés par le modèle. Le prof ne cite que ceux-là ; l'espace parent
 * montrera les mêmes.
 */

export interface AttemptRecord {
  /** Jour au Québec (AAAA-MM-JJ). */
  day: string;
  objectif: string;
  correct: boolean;
  /** Premier essai de cet exercice. */
  firstTry: boolean;
}

export interface ProgressInput {
  today: string;
  /** Tentatives des 30 derniers jours, dans l'ordre. */
  attempts: readonly AttemptRecord[];
  /** Jours où l'enfant a travaillé avec le prof, dans les 7 derniers jours. */
  practiceDays: readonly string[];
  /** Bonnes réponses de suite dans la séance (état du moment). */
  streak: number;
  /** Nom court de chaque objectif, pour la phrase. */
  titleOf: (objectif: string) => string;
}

export const MAX_FACTS = 4;

function dayName(day: string, today: string): string {
  const days = daysBetween(day, today);
  if (days === 1) return "hier";
  const full = formatDateFr(day);
  if (days < 7) return full.split(" ")[0] ?? full;
  return `le ${full.split(" ").slice(1, 3).join(" ")}`;
}

function score(records: readonly AttemptRecord[]): { ok: number; total: number } {
  const first = records.filter((r) => r.firstTry);
  return { ok: first.filter((r) => r.correct).length, total: first.length };
}

export function computeProgressFacts(input: ProgressInput): string[] {
  const facts: string[] = [];
  if (input.streak >= 3) facts.push(`${input.streak} bonnes réponses de suite pendant cette séance.`);

  const todayRecords = input.attempts.filter((r) => r.day === input.today);
  const objectives = [...new Set(todayRecords.map((r) => r.objectif))];
  for (const objectif of objectives) {
    const title = input.titleOf(objectif);
    const mine = input.attempts.filter((r) => r.objectif === objectif);
    const now = score(mine.filter((r) => r.day === input.today));
    const before = mine.filter((r) => r.day < input.today);
    const previousDay = before.filter((r) => r.firstTry).at(-1)?.day;
    if (previousDay !== undefined && now.total >= 2) {
      const then = score(before.filter((r) => r.day === previousDay));
      if (then.total > 0 && now.ok / now.total > then.ok / then.total) {
        facts.push(`${title} : ${then.ok} sur ${then.total} ${dayName(previousDay, input.today)}, ${now.ok} sur ${now.total} aujourd'hui.`);
        continue;
      }
    }
    const succeededBefore = before.some((r) => r.firstTry && r.correct);
    if (!succeededBefore && now.ok > 0) facts.push(`Première bonne réponse du premier coup en « ${title} ».`);
  }

  const days = new Set(input.practiceDays.filter((d) => daysBetween(d, input.today) < 7));
  if (days.size >= 2) facts.push(`${days.size} jours de pratique cette semaine.`);
  return facts.slice(0, MAX_FACTS);
}
