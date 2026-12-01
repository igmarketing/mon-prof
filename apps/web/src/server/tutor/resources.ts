import {
  type Curriculum,
  type FrenchData,
  frenchDataForGrade,
  type Grade,
  loadCurriculum,
  type Objective,
  objectivesForGrade,
} from "@mon-prof/curriculum";
import { loadInstructions } from "@mon-prof/tutor";
import { curriculumDir, tutorConsignesDir } from "../paths";

/**
 * Consignes du prof et catalogue des objectifs validés, lus sur le disque une fois
 * (gardés sur `globalThis` pour survivre aux rechargements à chaud). En développement,
 * les consignes sont relues à chaque tour : une modification s'applique tout de suite.
 */

interface TutorResourcesCache {
  curriculum: Curriculum;
  catalogs: Map<Grade, Objective[]>;
  french: Map<Grade, FrenchData>;
  instructions: string;
}

const store = globalThis as typeof globalThis & { __monProfTutor?: TutorResourcesCache };

function cache(): TutorResourcesCache {
  if (store.__monProfTutor === undefined) {
    store.__monProfTutor = {
      curriculum: loadCurriculum(curriculumDir()),
      catalogs: new Map(),
      french: new Map(),
      instructions: loadInstructions(tutorConsignesDir()),
    };
  }
  return store.__monProfTutor;
}

export function tutorInstructions(): string {
  if (process.env.NODE_ENV === "development") {
    return loadInstructions(tutorConsignesDir());
  }
  return cache().instructions;
}

/** Objectifs validés de l'année (vide si aucune année). */
export function catalogFor(grade: Grade | null): Objective[] {
  if (grade === null) {
    return [];
  }
  const c = cache();
  let catalog = c.catalogs.get(grade);
  if (catalog === undefined) {
    catalog = objectivesForGrade(c.curriculum, grade);
    c.catalogs.set(grade, catalog);
  }
  return catalog;
}

/**
 * Données de français validées de l'année (mots de la liste orthographique, conjugaisons
 * d'Usito), ou null s'il n'y en a pas : les exercices de français ne sont alors pas offerts.
 */
export function frenchFor(grade: Grade | null): FrenchData | null {
  if (grade === null) {
    return null;
  }
  const c = cache();
  let data = c.french.get(grade);
  if (data === undefined) {
    data = frenchDataForGrade(c.curriculum, grade);
    c.french.set(grade, data);
  }
  return data.mots.length > 0 || data.verbes.length > 0 ? data : null;
}

/** Niveau du profil (1 à 6) → année du programme (« 1re », « 4e »). */
export function gradeOf(level: number | null | undefined): Grade | null {
  if (level === null || level === undefined || level < 1 || level > 6) {
    return null;
  }
  return level === 1 ? "1re" : (`${level}e` as Grade);
}
