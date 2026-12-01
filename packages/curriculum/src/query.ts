import type { Curriculum, CurriculumFile } from "./load";
import type { FrenchElement, Grade, MathElement, ValidationState } from "./schema";

export type GradeElement =
  | { matiere: "francais"; file: string; element: FrenchElement; validation: ValidationState | undefined }
  | { matiere: "mathematique"; file: string; element: MathElement; validation: ValidationState | undefined };

/** État de validation d'un fichier pour une année (undefined = année non couverte par le fichier). */
export function fileValidation(file: CurriculumFile, grade: Grade): ValidationState | undefined {
  return file.data.validation[grade];
}

/**
 * Éléments des tableaux par année qui ont un statut pour cette année.
 * Par défaut, seulement ceux des fichiers validés par le parent pour cette année
 * (règle : les données « a_valider » ne servent jamais avec les enfants).
 */
export function elementsForGrade(
  c: Curriculum,
  grade: Grade,
  options: { includeUnvalidated?: boolean } = {},
): GradeElement[] {
  const out: GradeElement[] = [];
  for (const f of c.files) {
    if (f.kind !== "francais" && f.kind !== "mathematique") continue;
    const validation = fileValidation(f, grade);
    if (validation !== "valide" && !options.includeUnvalidated) continue;
    if (f.kind === "francais") {
      for (const e of f.data.elements) {
        if (e.progression?.[grade]) out.push({ matiere: "francais", file: f.path, element: e, validation });
      }
    } else {
      for (const e of f.data.elements) {
        if (e.progression?.[grade]) out.push({ matiere: "mathematique", file: f.path, element: e, validation });
      }
    }
  }
  return out;
}
