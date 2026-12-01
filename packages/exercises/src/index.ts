export {
  answerText,
  checkAnswer,
  type CheckResult,
  type ExpectedAnswer,
  type KnownError,
  normalizeWord,
  parseFraction,
  parseNumber,
  readSelection,
  spellingRemark,
  wordsToNumber,
} from "./answers";
export { FRENCH_FAMILIES, frenchFamilyReady, type Plural, type PluralRule, pluralOf, soundKey } from "./francais";
export {
  CONJUGATION_CHOICES,
  type ConjugationChoice,
  type Exercise,
  FAMILIES,
  FAMILY_IDS,
  type Family,
  type FamilyId,
  familyForObjective,
  type FrenchBank,
  type FrenchWord,
  type Level,
  type Theme,
} from "./families";
export { firstStep } from "./first-step";
export { checkExercise, generateExercise, type ReadyExercise } from "./generate";
export { createRng, newSeed, type Rng } from "./rng";
