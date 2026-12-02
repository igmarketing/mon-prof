import { Manipulation, QUAD_FIGURES, VisualSpec } from "@mon-prof/visuals";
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
  z.object({
    kind: z.literal("ensemble"),
    elements: z.array(z.string()).min(1),
    attendus: z.array(z.number().int().min(0)),
    /** Autres réponses justes (2 côtés parallèles d'un rectangle : l'une ou l'autre paire). */
    alternatives: z.array(z.array(z.number().int().min(0))).optional(),
  }),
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
  /** Visuel qui fait partie de la question (la figure à nommer), montré avec elle. */
  illustration: VisualSpec.nullable().optional(),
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

// ---------------------------------------------------------------------------
// Ouverture guidée et choix au tableau (demande du parent, 2 décembre 2026)
// ---------------------------------------------------------------------------

/** Sujets de l'ouverture de séance, réglés un à un : le prof guide, l'enfant répond. */
export const OPENING_TOPICS = ["humeur", "examens", "en_classe_mathematique", "en_classe_francais", "difficultes", "choix"] as const;
export const OpeningTopic = z.enum(OPENING_TOPICS);
export type OpeningTopic = z.infer<typeof OpeningTopic>;

/** Questions de l'ouverture (chacune avec ses boutons, préparés par le code). */
export const OPENING_QUESTIONS = [
  "examens",
  "examen_date",
  "examen_notions",
  "en_classe_mathematique",
  "en_classe_francais",
  "ressenti",
  "difficultes",
  "difficultes_theme",
  "choix",
  "choix_matiere",
  "choix_theme",
] as const;
export const OpeningQuestionKey = z.enum(OPENING_QUESTIONS);
export type OpeningQuestionKey = z.infer<typeof OpeningQuestionKey>;

export const Opening = z.object({
  /** L'ouverture est finie : on travaille. */
  finie: z.boolean(),
  reglees: z.array(OpeningTopic),
  /** Examen en train d'être décrit au tableau (matière, puis date, puis notions). */
  examen: z.object({ matiere: Matiere, date: z.string().nullable() }).nullable(),
  /** « Non, autre chose » : montrer la grille des thèmes de cette matière pour « en classe ». */
  grilleClasse: Matiere.nullable(),
  /** Thème vu en classe dont on demande le ressenti (facile ou difficile). */
  suivi: z.object({ matiere: Matiere, theme: z.string() }).nullable(),
  /** « Oui, c'est difficile en maths » : la grille des thèmes de cette matière. */
  difficile: Matiere.nullable(),
  /** « Autre chose » au choix du jour, puis la matière : la grille de ses thèmes. */
  matiere: Matiere.nullable(),
  autre: z.boolean(),
  /** Dernière question montrée au tableau, et combien de fois de suite (pas de boucle). */
  enCours: z.object({ question: OpeningQuestionKey, fois: z.number().int().min(1) }).nullable(),
});
export type Opening = z.infer<typeof Opening>;

export function initialOpening(): Opening {
  return {
    finie: false,
    reglees: [],
    examen: null,
    grilleClasse: null,
    suivi: null,
    difficile: null,
    matiere: null,
    autre: false,
    enCours: null,
  };
}

/** Ce que veut dire un bouton, pour le code (jamais montré tel quel). */
export const ChoiceValue = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("examen_matiere"), matiere: Matiere }),
  z.object({ kind: z.literal("aucun_examen") }),
  z.object({ kind: z.literal("date"), date: z.string() }),
  z.object({ kind: z.literal("plus_tard") }),
  z.object({ kind: z.literal("theme"), matiere: Matiere, theme: z.string() }),
  z.object({ kind: z.literal("encore"), matiere: Matiere, theme: z.string() }),
  z.object({ kind: z.literal("ressenti"), niveau: z.enum(["facile", "un_peu", "difficile"]) }),
  z.object({ kind: z.literal("difficulte_matiere"), matiere: Matiere }),
  z.object({ kind: z.literal("matiere"), matiere: Matiere }),
  z.object({
    kind: z.literal("suggestion"),
    matiere: Matiere,
    objectifs: z.array(z.string()).min(1).max(8),
    theme: z.string().nullable(),
  }),
  z.object({ kind: z.literal("rien") }),
  z.object({ kind: z.literal("ne_sait_pas") }),
  z.object({ kind: z.literal("autre") }),
  z.object({ kind: z.literal("libre") }),
]);
export type ChoiceValue = z.infer<typeof ChoiceValue>;

export const ChoiceOption = z.object({
  id: z.string(),
  libelle: z.string(),
  icone: z.string().nullable(),
  /** Petite ligne sous le bouton (« Ton examen vendredi », « Comme en classe »). */
  detail: z.string().nullable().default(null),
  valeur: ChoiceValue,
});
export type ChoiceOption = z.infer<typeof ChoiceOption>;

/** Boutons montrés au tableau : la question et ses choix. */
export const BoardChoice = z.object({
  id: z.string(),
  question: z.string(),
  /**
   * « ouverture » : préparés par le code ; « prof » : proposés par le prof (`proposer_choix`) ;
   * « pause » : le bouton « C'est fait ! » de la pause bouge, mis par le code.
   */
  source: z.enum(["ouverture", "prof", "pause"]),
  ouverture: OpeningQuestionKey.nullable(),
  /** Une grille de thèmes (plus de 4 boutons, en images). */
  grille: z.boolean(),
  options: z.array(ChoiceOption).min(1).max(10),
});
export type BoardChoice = z.infer<typeof BoardChoice>;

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
      travail: z.string().nullable().optional(),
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
  /** Ouverture guidée : examens, ce qu'il voit en classe, ce qui est difficile, choix du jour. */
  ouverture: Opening.default(initialOpening),
  /** Boutons au tableau en attente d'un clic, ou null. */
  choix: BoardChoice.nullable().default(null),
  /** Compteur des boutons montrés (identifiants des choix). */
  choixNumero: z.number().int().min(0).default(0),
  /**
   * Ce qu'il a choisi à l'ouverture (le réchauffement change la notion en cours, pas ce choix) :
   * la notion du jour et la pratique portent là-dessus.
   */
  choixDuJour: z
    .object({ libelle: z.string(), matiere: Matiere, objectifs: z.array(z.string()).min(1).max(12) })
    .nullable()
    .default(null),
  /**
   * Visuel au tableau en ce moment (afficher_visuel, montrer_aide_visuelle), tenu par le code :
   * le prof sait ce que l'enfant voit, ne le redessine pas pour rien et en montre un autre quand
   * on parle d'autre chose (première séance réelle, 2 décembre 2026).
   */
  tableau: z
    .object({
      spec: VisualSpec,
      description: z.string(),
      /** Tour de l'enfant où il est apparu (`childTurns` à ce moment). */
      tour: z.number().int().min(0),
    })
    .nullable()
    .default(null),
  /**
   * Figures de géométrie réussies pendant la séance, par objectif : le prof sait ce que l'enfant
   * connaît déjà et choisit lui-même une autre figure (premier essai réel : un 2e rectangle de suite).
   */
  figuresReussies: z
    .array(z.object({ objectif: z.string(), figure: z.enum(QUAD_FIGURES) }))
    .max(60)
    .default([]),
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
    ouverture: initialOpening(),
    choix: null,
    choixNumero: 0,
    choixDuJour: null,
    tableau: null,
    figuresReussies: [],
    ended: false,
  };
}

/** Lit un état stocké ; un état illisible (ancienne version) repart de zéro plutôt que de bloquer l'enfant. */
export function parseSessionState(value: unknown): SessionState {
  const parsed = SessionState.safeParse(value);
  if (!parsed.success) return initialSessionState();
  // Séance commencée avant l'ouverture guidée : on ne lui pose pas les questions du début en plein travail.
  const hadOpening = typeof value === "object" && value !== null && "ouverture" in value;
  if (!hadOpening && parsed.data.childTurns > 0) {
    return { ...parsed.data, ouverture: { ...parsed.data.ouverture, finie: true } };
  }
  return parsed.data;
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
