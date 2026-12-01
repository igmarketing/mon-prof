export { CONSIGNE_FILES, defaultConsignesDir, loadInstructions } from "./consignes";
export {
  addDays,
  daysBetween,
  formatDateFr,
  formatDaysFromNow,
  isIsoDate,
  QUEBEC_TIME_ZONE,
  quebecDate,
  quebecTime,
  schoolYearOf,
} from "./calendar";
export { ageOn, type ChildSheet, gradeLabel, renderChildSheet } from "./child";
export {
  buildTurnInput,
  type ContentPart,
  HISTORY_LIMIT,
  type HistoryMessage,
  type LatestInput,
  type ModelInputItem,
  renderMomentState,
  renderSessionContext,
  type TurnContextInput,
  type UpcomingExam,
} from "./context";
export {
  type ObjectiveMatch,
  renderObjective,
  resolveObjectives,
  type ResolvedObjectives,
  searchObjectives,
  summarizeObjective,
} from "./objectives";
export {
  DETOUR_CATEGORIES,
  DetourCategory,
  escalationFor,
  initialSessionState,
  Matiere,
  MATIERES,
  normalizeText,
  parseSessionState,
  PRAISE_FORMULAS,
  recordDetour,
  rememberPraise,
  SessionState,
} from "./state";
export {
  type AvatarCue,
  cleanForSpeech,
  type Emotion,
  EMOTIONS,
  type Gesture,
  GESTURES,
  parseCue,
  type PlacedCue,
  SentenceSplitter,
  type SpokenChunk,
  type SpokenStreamOutput,
  SpokenTextStream,
  type TagPart,
  TagStripper,
} from "./speech";
export {
  ALERT_REASONS,
  ALERT_REASONS_FROM_MODEL,
  type AlertReason,
  END_REASONS,
  executeTool,
  type FunctionTool,
  MOVE_BREAK_ACTIVITIES,
  TOOL_NAMES,
  TOOL_SCHEMAS,
  toolDefinitions,
  type ToolEnv,
  type ToolEvent,
  type ToolName,
  type ToolResult,
  type TutorStore,
} from "./tools";
export {
  DEFAULT_MAX_ROUNDS,
  type ModelEvent,
  type ModelRequest,
  runTutorTurn,
  type TurnDeps,
  type TurnOutput,
} from "./turn";
export { checkTutorText, MAX_SENTENCES, MAX_WORDS_PER_SENTENCE, sentencesOf, type TextIssue, wordCount } from "./checks";
export {
  EVAL_CHILDREN,
  EVAL_SCENARIOS,
  EVAL_TODAY,
  type EvalExpectations,
  type EvalOutcome,
  type EvalScenario,
  type EvalVerdict,
  judgeScenario,
  scenarioState,
  TONE_RUBRIC,
} from "./eval";
export {
  type AppliedAnswer,
  applyAnswer,
  ATTEMPTS_BEFORE_ANSWER,
  exerciseVisual,
  looksLikeAnswer,
  practiceFor,
  recommendedLevel,
  regenerate,
  renderExercise,
  renderOfferedExercises,
  snapshotOf,
} from "./practice";
export { type AttemptRecord, computeProgressFacts, MAX_FACTS, type ProgressInput } from "./progress";
export { ExerciseSnapshot, Level } from "./state";
