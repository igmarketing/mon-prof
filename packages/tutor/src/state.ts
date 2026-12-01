import { Manipulation, VisualSpec } from "@mon-prof/visuals";
import { z } from "zod";
import { HUMEURS, initialPlan, PLAN_STEPS } from "./plan";

/**
 * État d'une séance, tenu par le code (docs/prof-personnalite.md : « le code compte,
 * le modèle s'adapte »). Stocké en JSON dans la base, validé par Zod à la lecture.
 */

export const MATIERES = ["francais", "mathematique"] as const;
export const Matiere = z.enum(MATIERES);
export type Matiere = z.infer<typeof Matiere>;

/** Catégories de détour (tableau « Selon le type de détour »). */
export const DETOUR_CATEGORIES = [
  "personnel",
  "question_hors_programme",
  "demande_hors_ecole",
  "sortir_du_role",
  "inapproprie",
] as const;
export const DetourCategory = z.enum(DETOUR_CATEGORIES);
export type DetourCategory = z.infer<typeof DetourCategory>;

export const Level = z.union([z.literal(1), z.literal(2), z.literal(3)]);

/** Bonne réponse gardée avec l'exercice (même forme que `ExpectedAnswer` du paquet exercises). */
const StoredAnswer = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("nombre"), centiemes: z.number().int() }),
  z.object({ kind: z.literal("fraction"), num: z.number().int(), den: z.number().int(), equivalentes: z.boolean() }),
  z.object({
    kind: z.literal("choix"),
    options: z.array(z.string()).min(1),
    correct: z.number().int().min(0),
    valeurs: z.array(z.number().nullable()).optional(),
  }),
  z.object({ kind: z.literal("mot"), attendus: z.array(z.string()).min(1) }),
  z.object({ kind: z.literal("ensemble"), elements: z.array(z.string()).min(1), attendus: z.array(z.number().int().min(0)) }),
]);

/** Ce que le code garde de l'exercice en cours. La bonne réponse n'est montrée au prof qu'après deux essais ratés. */
export const ExerciseSnapshot = z.object({
  id: z.string(),
  objectif: z.string(),
  famille: z.string(),
  niveau: Level,
  graine: z.number().int(),
  theme: z.object({ objets: z.string(), prenom: z.string(), fille: z.boolean() }).nullable(),
  consigne: z.string(),
  enonce: z.string(),
  saisie: z.enum(["pave", "fraction", "choix", "texte", "manipuler"]),
  choix: z.array(z.string()).nullable(),
  reponseTexte: z.string(),
  /**
   * Réponse, erreurs connues et visuel gardés avec l'exercice : la vérification ne dépend plus
   * d'une régénération (les données de français peuvent changer). Absents des anciens exercices.
   */
  reponse: StoredAnswer.optional(),
  erreursConnues: z
    .array(z.object({ centiemes: z.number().int().optional(), texte: z.string().optional(), remarque: z.string() }))
    .optional(),
  visuel: VisualSpec.nullable().optional(),
  /** Dictée : ce que la voix dit. Jamais envoyé au modèle ni affiché. */
  aDire: z.string().optional(),
  /** Ce que l'enfant manipule au tableau pour répondre (phase 4, étape 4), sans la réponse. */
  manipulation: Manipulation.nullable().optional(),
  /** Indice 3 de l'échelle : la première étape, préparée par le code (montrée au prof à la 3e erreur seulement). */
  premiereEtape: z.string().optional(),
  /** Moment où l'exercice est apparu (ISO 8601) : repère les réponses au hasard très rapides. */
  montreA: z.string().optional(),
  /** Question d'un mini-examen : une seule chance, pas d'indice (phase 4, étape 6). */
  examen: z.boolean().optional(),
  aVisuel: z.boolean(),
  tentatives: z.number().int().min(0),
  resolu: z.boolean(),
  dernier: z
    .object({ reponse: z.string(), lu: z.string().nullable(), statut: z.enum(["juste", "faux"]), remarque: z.string().nullable() })
    .nullable(),
});
export type ExerciseSnapshot = z.infer<typeof ExerciseSnapshot>;

export const SessionState = z.object({
  version: z.literal(1),
  /** Messages de l'enfant reçus pendant la séance. */
  childTurns: z.number().int().min(0),
  detours: z.object({
    total: z.number().int().min(0),
    byCategory: z.partialRecord(DetourCategory, z.number().int().min(0)),
  }),
  moveBreaks: z.object({
    count: z.number().int().min(0),
    /** Moment de la dernière pause bouge (ISO 8601), ou null. */
    lastAt: z.string().nullable(),
  }),
  /** Tenus par la vérification des réponses (exercices, étape 2). */
  consecutiveErrors: z.number().int().min(0),
  consecutiveSuccesses: z.number().int().min(0),
  /** Dernières formules d'encouragement du prof, pour qu'il varie. */
  recentPraise: z.array(z.string()).max(8),
  /** Notion en cours : objectifs officiels choisis avec `choisir_notion`. */
  focus: z.object({ matiere: Matiere, objectifs: z.array(z.string()).min(1).max(8) }).nullable(),
  /** Exercice en cours (régénéré à partir de sa graine pour vérifier les réponses). */
  exercise: ExerciseSnapshot.nullable().default(null),
  /** Dernier niveau utilisé pour chaque objectif (difficulté conseillée). */
  levels: z.record(z.string(), Level).default({}),
  /** Le parent a déjà été averti pour du contenu inapproprié répété (une fois par séance). */
  inappropriateReported: z.boolean(),
  /** Plan de séance en 7 étapes (phase 4, étape 5). */
  plan: z
    .object({
      etape: z.enum(PLAN_STEPS),
      depuis: z.string().nullable(),
      faites: z.array(z.enum(PLAN_STEPS)),
      defi: z
        .object({ objectif: z.string(), niveau: Level, reussites: z.number().int().min(0), bonus: z.boolean() })
        .nullable(),
    })
    .default(initialPlan),
  /** Mini-examen de la séance (phase 4, étape 6). */
  miniExam: z
    .object({
      objectifs: z.array(z.string()).min(1),
      /** Examen annoncé que ce mini-examen prépare, s'il y en a un. */
      examId: z.string().nullable(),
      questions: z
        .array(
          z.object({
            objectif: z.string(),
            niveau: Level,
            exerciseId: z.string().nullable(),
            resultat: z.enum(["juste", "faux"]).nullable(),
          }),
        )
        .min(1)
        .max(10),
      /** Prochaine question à poser (= nombre de questions répondues). */
      index: z.number().int().min(0),
      derniere: z.object({ numero: z.number().int().min(1), juste: z.boolean() }).nullable(),
      /** Première question manquée, rouverte à la fin pour la reprendre avec les indices. */
      manquee: ExerciseSnapshot.nullable(),
      fini: z.boolean(),
      /** Le prof doit annoncer les résultats à ce tour-ci (une seule fois). */
      annonce: z.boolean(),
    })
    .nullable()
    .default(null),
  /** Météo de l'humeur choisie à l'accueil. */
  humeur: z.enum(HUMEURS).nullable().default(null),
  /** Signaux de décrochage comptés par le code (remis à zéro à une réussite). */
  signaux: z
    .object({ jeSaisPas: z.number().int().min(0), rapides: z.number().int().min(0) })
    .default({ jeSaisPas: 0, rapides: 0 }),
  ended: z.boolean(),
});
export type SessionState = z.infer<typeof SessionState>;

export function initialSessionState(): SessionState {
  return {
    version: 1,
    childTurns: 0,
    detours: { total: 0, byCategory: {} },
    moveBreaks: { count: 0, lastAt: null },
    consecutiveErrors: 0,
    consecutiveSuccesses: 0,
    recentPraise: [],
    focus: null,
    exercise: null,
    levels: {},
    inappropriateReported: false,
    plan: initialPlan(),
    miniExam: null,
    humeur: null,
    signaux: { jeSaisPas: 0, rapides: 0 },
    ended: false,
  };
}

/** Lit un état stocké ; un état illisible (ancienne version) repart de zéro plutôt que de bloquer l'enfant. */
export function parseSessionState(value: unknown): SessionState {
  const parsed = SessionState.safeParse(value);
  return parsed.success ? parsed.data : initialSessionState();
}

// ---------------------------------------------------------------------------
// Escalade des détours
// ---------------------------------------------------------------------------

/** Ce que le prof fait au n-ième détour de la séance. */
export function escalationFor(detourNumber: number): string {
  if (detourNumber <= 1) {
    return "1er détour : réponse brève et chaleureuse, puis un pont vers la tâche.";
  }
  if (detourNumber === 2) {
    return "2e détour : rappel positif du but, avec un mini-objectif clair (« Encore deux questions, et c'est la pause bouge ! »).";
  }
  if (detourNumber === 3) {
    return "3e détour : propose une pause bouge, ou un choix entre deux activités d'école.";
  }
  return `${detourNumber}e détour : garde le même ton et continue de recentrer gentiment.`;
}

/** Ajoute un détour à l'état (copie) et rend le numéro du détour. */
export function recordDetour(state: SessionState, category: DetourCategory): { state: SessionState; number: number } {
  const number = state.detours.total + 1;
  return {
    number,
    state: {
      ...state,
      detours: {
        total: number,
        byCategory: { ...state.detours.byCategory, [category]: (state.detours.byCategory[category] ?? 0) + 1 },
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Encouragements variés
// ---------------------------------------------------------------------------

/** Formules d'encouragement repérées dans le texte du prof (pour l'aider à varier). */
export const PRAISE_FORMULAS = [
  "bravo",
  "bien joué",
  "super",
  "excellent",
  "génial",
  "wow",
  "chapeau",
  "bon travail",
  "beau travail",
  "parfait",
  "exactement",
  "fantastique",
  "impressionnant",
  "bien vu",
  "tu l'as",
  "yes",
  "belle stratégie",
  "bonne stratégie",
] as const;

/** Normalise pour comparer sans tenir compte des accents ni des apostrophes typographiques. */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[’‘`´]/g, "'");
}

/** Met à jour la liste des dernières formules utilisées (les plus récentes à la fin). */
export function rememberPraise(state: SessionState, tutorText: string): SessionState {
  const normalized = ` ${normalizeText(tutorText).replace(/[^a-z' ]+/g, " ")} `;
  // Dans l'ordre où elles apparaissent dans le texte.
  const used = PRAISE_FORMULAS.map((f) => ({ f, at: normalized.indexOf(` ${normalizeText(f)} `) }))
    .filter((x) => x.at !== -1)
    .sort((a, b) => a.at - b.at)
    .map((x) => x.f);
  if (used.length === 0) return state;
  const recent = [...state.recentPraise.filter((p) => !used.includes(p as (typeof PRAISE_FORMULAS)[number])), ...used];
  return { ...state, recentPraise: recent.slice(-5) };
}
