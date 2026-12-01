import type { Curriculum } from "./load";
import { fileValidation } from "./query";
import type { ConjugationTense, Grade, WordEntry } from "./schema";

/**
 * Données de français d'une année pour les exercices (phase 4, étape 3) : les mots de la liste
 * orthographique officielle (Usito, avec classe, genre, nombre) et les formes conjuguées des
 * verbes et des temps que l'annexe 8 associe à l'année ou aux années précédentes.
 * Seulement les données validées pour l'année : la bonne réponse vient toujours d'ici.
 */

export interface FrenchVerb {
  /** Infinitif, en minuscules (ex. « aimer »). */
  infinitif: string;
  temps: Partial<Record<ConjugationTense, { pronoms: string[]; formes: string[] }>>;
  participePasse: string[];
}

export interface FrenchData {
  mots: WordEntry[];
  verbes: FrenchVerb[];
}

const GRADE_ORDER = ["1re", "2e", "3e", "4e", "5e", "6e"];

/** Une case de l'annexe 8 (« 3e », « 3e-4e », « 4e »…) est-elle enseignée au plus tard en `grade` ? */
function taughtBy(cell: string | null | undefined, grade: Grade): boolean {
  if (cell === null || cell === undefined) return false;
  const first = cell.split("-")[0] ?? cell;
  return GRADE_ORDER.indexOf(first) !== -1 && GRADE_ORDER.indexOf(first) <= GRADE_ORDER.indexOf(grade);
}

export function frenchDataForGrade(c: Curriculum, grade: Grade): FrenchData {
  const mots: WordEntry[] = [];
  const verbes: FrenchVerb[] = [];
  const annexe = c.files.find((f) => f.kind === "verbes-temps");
  for (const f of c.files) {
    if (f.kind === "liste-orthographique" && fileValidation(f, grade) === "valide") {
      mots.push(...(f.data.annees[grade]?.entrees ?? []));
    }
    if (f.kind === "conjugaisons" && fileValidation(f, grade) === "valide" && annexe?.kind === "verbes-temps") {
      for (const v of f.data.verbes) {
        const row = annexe.data.verbes.find((r) => r.verbe === v.verbe);
        if (row === undefined) continue;
        const temps: FrenchVerb["temps"] = {};
        for (const [key, tense] of Object.entries(v.temps) as [ConjugationTense, (typeof v.temps)[ConjugationTense]][]) {
          if (tense && taughtBy(row.annees[tense.colonne], grade)) temps[key] = { pronoms: tense.pronoms, formes: tense.formes };
        }
        if (Object.keys(temps).length === 0) continue;
        verbes.push({
          infinitif: v.verbe.toLocaleLowerCase("fr-CA"),
          temps,
          participePasse: taughtBy(row.annees["participe-passe"], grade) ? v.participe_passe : [],
        });
      }
    }
  }
  return { mots, verbes };
}
