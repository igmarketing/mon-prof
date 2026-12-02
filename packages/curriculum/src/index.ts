export * from "./schema";
export { loadCurriculum, defaultCurriculumRoot, CurriculumError, type Curriculum, type CurriculumFile } from "./load";
export { checkCurriculum, canonicalConjugationSha256, canonicalWordLine, canonicalWordListSha256, parentNumero } from "./checks";
export { elementsForGrade, fileValidation, type GradeElement } from "./query";
export { objectivesForGrade, type Objective } from "./objectives";
export { type FrenchData, frenchDataForGrade, type FrenchVerb } from "./french";
export { matchesPrefix, type Theme, type ThemeDef, THEMES, themeDef, themeIdsOf, themesForCatalog } from "./themes";
