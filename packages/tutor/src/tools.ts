import type { Objective, Theme } from "@mon-prof/curriculum";
import { CONJUGATION_CHOICES, type FrenchBank, generateExercise } from "@mon-prof/exercises";
import {
  describeVisual,
  type Manipulation,
  parseVisual,
  QUAD_FIGURES,
  QUAD_NAMES,
  VISUAL_DESCRIPTIONS,
  VISUAL_STEPS,
  VisualSpec,
  visualSteps,
} from "@mon-prof/visuals";
import { z } from "zod";
import { addDays, daysBetween, formatDateFr, formatDaysFromNow, isIsoDate } from "./calendar";
import { renderObjective, resolveObjectives, searchObjectives, summarizeObjective } from "./objectives";
import { notionTitle, startMiniExam } from "./exam";
import { choiceEventOf, choiceViewOf, nextOpeningQuestion, type OpeningInput, profChoiceOptions, settleTopic, themeObjectives, withChoice } from "./opening";
import { type BreakSettings, breakStatus, earlyBreakReason } from "./breaks";
import { finishPlan, moveToStep, PLAN_INFO, planAfterMoveBreak, type PlanStep, starsOf, stepMinutes } from "./plan";
import { exerciseEventOf, exerciseVisual, practiceFor, recommendedLevel, repeatsExercise, snapshotOf } from "./practice";
import { DetourCategory, escalationFor, Level, Matiere, recordDetour, type SessionState } from "./state";
import { exerciseFigure, visualFacts } from "./board";

/**
 * Outils du prof (function calling). Chaque appel est validé par Zod ; un appel invalide
 * est refusé et l'erreur est renvoyée au modèle pour qu'il corrige (docs/ia-modeles.md).
 * Le code exécute, tient les compteurs et vérifie les objectifs : le modèle propose seulement.
 */

const ObjectiveId = z
  .string()
  .regex(/^(fr|ma)\.[A-Za-z0-9.-]+$/, "identifiant d'objectif mal formé (voir chercher_objectifs)")
  .max(160);

/** Motifs qu'un appel du modèle peut donner à `signaler_au_parent`. */
export const ALERT_REASONS_FROM_MODEL = [
  "tristesse",
  "peur",
  "intimidation",
  "quelqu_un_lui_fait_du_mal",
  "sante",
  "autre",
] as const;

/** Tous les motifs d'alerte, y compris ceux que le code ajoute lui-même. */
export const ALERT_REASONS = [
  ...ALERT_REASONS_FROM_MODEL,
  "contenu_inapproprie_repete",
  "notion_hors_programme",
] as const;
export type AlertReason = (typeof ALERT_REASONS)[number];

export const MOVE_BREAK_ACTIVITIES = ["etirements", "sauts", "respiration", "au_choix"] as const;

/** Titre de la pause au tableau, au-dessus du bouton « C'est fait ! ». */
const MOVE_BREAK_TITLES: Record<(typeof MOVE_BREAK_ACTIVITIES)[number], string> = {
  etirements: "Pause bouge : on s'étire !",
  sauts: "Pause bouge : on saute !",
  respiration: "Pause bouge : on respire !",
  au_choix: "Pause bouge : à toi de bouger !",
};
export const END_REASONS = ["fin_prevue", "enfant_fatigue", "demande_enfant", "autre"] as const;

export const TOOL_SCHEMAS = {
  chercher_objectifs: z.strictObject({
    matiere: Matiere,
    mots_cles: z.string().trim().min(2).max(120).describe("Mots-clés simples, ex. « fractions », « accord du verbe »."),
  }),
  choisir_notion: z.strictObject({
    matiere: Matiere,
    objectifs: z.array(ObjectiveId).min(1).max(5).describe("Identifiants trouvés avec chercher_objectifs."),
  }),
  enregistrer_examen: z.strictObject({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Date de l'examen, AAAA-MM-JJ."),
    matiere: Matiere,
    description: z.string().trim().min(2).max(200).describe("Ce que l'enfant a dit de l'examen, en une phrase."),
    objectifs: z.array(ObjectiveId).max(12).default([]).describe("Identifiants trouvés avec chercher_objectifs."),
    themes: z
      .array(z.string().trim().min(2).max(40))
      .max(3)
      .default([])
      .describe("Thèmes de la section « Programme de l'année » (ex. « fractions ») : le code ajoute leurs objectifs."),
    notions_sans_objectif: z
      .array(z.string().trim().min(2).max(120))
      .max(8)
      .default([])
      .describe("Notions de l'examen qui ne correspondent à aucun objectif trouvé."),
  }),
  noter_detour: z.strictObject({ categorie: DetourCategory }),
  signaler_au_parent: z.strictObject({
    motif: z.enum(ALERT_REASONS_FROM_MODEL),
    resume: z.string().trim().min(5).max(300).describe("Résumé court et factuel, sans jugement."),
  }),
  pause_bouge: z.strictObject({ activite: z.enum(MOVE_BREAK_ACTIVITIES) }),
  noter_observation: z.strictObject({
    observation: z.string().trim().min(5).max(300).describe("Un fait utile pour la prochaine fois."),
  }),
  terminer_seance: z.strictObject({ raison: z.enum(END_REASONS) }),
  proposer_exercice: z.strictObject({
    objectif: ObjectiveId.describe("Un objectif de la liste « Exercices offerts »."),
    niveau: Level.optional().describe("1, 2 ou 3 ; par défaut, le niveau conseillé par le code."),
    theme: z
      .string()
      .trim()
      .regex(/^[\p{L}' -]{2,30}$/u, "quelques mots, sans chiffres (ex. « cartes Pokémon »)")
      .optional()
      .describe("Objets au pluriel tirés des intérêts de l'enfant, pour une situation (ex. « cartes Pokémon »)."),
    temps: z
      .enum(CONJUGATION_CHOICES)
      .optional()
      .describe("Conjugaison seulement : le temps choisi avec l'enfant (sinon, le code le choisit selon le niveau)."),
    figure: z
      .enum(QUAD_FIGURES)
      .optional()
      .describe(
        "Géométrie : la figure que tu choisis (celle dont vous parlez, ou une nouvelle après une réussite : jamais une figure qu'il a déjà réussie). Sans elle, le code en tire une qu'il n'a pas encore réussie.",
      ),
  }),
  montrer_aide_visuelle: z.strictObject({}),
  afficher_visuel: z.strictObject({ visuel: VisualSpec }),
  lancer_mini_examen: z.strictObject({
    objectifs: z
      .array(ObjectiveId)
      .min(1)
      .max(5)
      .optional()
      .describe("Notions du mini-examen (liste « Exercices offerts ») ; par défaut, celles de l'examen qui approche, sinon la notion en cours."),
  }),
  rappeler_memoire: z.strictObject({
    question: z
      .string()
      .trim()
      .min(3)
      .max(200)
      .describe("Ce que tu cherches, ex. « le nom de son chien », « ce qui l'a aidé avec les fractions »."),
  }),
  proposer_choix: z.strictObject({
    question: z.string().trim().min(3).max(90).describe("La question écrite au tableau, courte (ex. « Une pause ou plus facile ? »)."),
    type: z
      .enum(["libre", "themes", "date_examen", "matiere"])
      .default("libre")
      .describe("libre : tes 2 à 4 choix ; themes : les thèmes de l'année d'une matière ; date_examen : les prochains jours d'école ; matiere : maths ou français."),
    matiere: Matiere.optional().describe("Pour le type « themes »."),
    options: z
      .array(
        z.strictObject({
          libelle: z.string().trim().min(1).max(40),
          icone: z.string().trim().min(1).max(8).optional().describe("Un emoji."),
        }),
      )
      .min(2)
      .max(4)
      .optional()
      .describe("Pour le type « libre » : 2 à 4 choix courts, chacun avec un emoji."),
  }),
  noter_ecole: z.strictObject({
    type: z
      .enum(["en_classe", "difficulte", "facile"])
      .describe("en_classe : ce qu'il fait en classe en ce moment ; difficulte : ce qu'il trouve difficile ; facile : ce qui va bien."),
    matiere: Matiere,
    themes: z
      .array(z.string().trim().min(2).max(40))
      .max(3)
      .default([])
      .describe("Thèmes de la section « Programme de l'année » (ex. « conjugaison »)."),
    precision: z.string().trim().min(2).max(150).optional().describe("Ses mots, courts (ex. « l'imparfait »)."),
  }),
  changer_etape: z.strictObject({
    etape: z
      .enum(["rechauffement", "notion", "pause", "pratique", "defi", "bilan"])
      .describe("L'étape où on passe (toujours plus loin dans le plan)."),
  }),
} as const;

export type ToolName = keyof typeof TOOL_SCHEMAS;
export const TOOL_NAMES = Object.keys(TOOL_SCHEMAS) as ToolName[];

const TOOL_DESCRIPTIONS: Record<ToolName, string> = {
  chercher_objectifs:
    "Cherche les objectifs officiels du programme de l'année de l'enfant qui correspondent à des mots-clés. Rend leurs identifiants et leurs énoncés.",
  choisir_notion:
    "Choisit la notion en cours (objectifs du programme). Le code rend les énoncés officiels et les garde dans le contexte. Une nouvelle notion vide le tableau : montre ensuite son visuel ou un exercice.",
  enregistrer_examen:
    "Enregistre un examen annoncé par l'enfant ou son parent : date, matière, notions (objectifs ou thèmes de l'année). Le code vérifie chaque objectif.",
  noter_detour: "Note que l'enfant sort du sujet. Le code tient le compte et rend le niveau d'escalade.",
  proposer_choix:
    "Montre des boutons au tableau pour ta question : l'enfant choisit d'un clic (ou en parlant). Pour toute question de choix : quoi pratiquer, pause ou plus facile, quel temps de verbe, quel thème, la date d'un examen.",
  noter_ecole:
    "Note ce qu'il t'a dit de l'école : ce qu'il fait en classe en ce moment, ce qu'il trouve difficile ou ce qui va bien. Le code le garde pour les prochaines séances et règle cette question de l'ouverture.",
  lancer_mini_examen:
    "Lance un mini-examen de 5 questions générées et corrigées par le code, sans chronomètre : une seule chance par question, pas d'indice ; le code passe seul à la question suivante et donne les réussites à la fin. Il prend la place du défi éclair.",
  changer_etape:
    "Passe à une étape plus loin du plan de séance (réchauffement, notion du jour, pause bouge, pratique, défi éclair, bilan). L'étape quittée donne une étoile à l'enfant ; une étape sautée, non.",
  signaler_au_parent:
    "Avertit le parent d'un sujet sensible (tristesse, peur, intimidation, quelqu'un lui fait du mal, santé).",
  pause_bouge: "Lance une pause active d'une minute, que tu guides ensuite.",
  noter_observation: "Note un fait utile pour la mémoire (intérêt, stratégie qui marche, mot qui décourage).",
  rappeler_memoire:
    "Cherche un souvenir précis dans ta mémoire des séances passées, quand la section « Mémoire » ne suffit pas. Rend les souvenirs trouvés, ou rien.",
  terminer_seance:
    "Termine la séance. Ton au revoir : un progrès réel de la séance, puis un avant-goût de la prochaine fois.",
  proposer_exercice:
    "Le code génère un exercice pour un objectif de la liste « Exercices offerts » (mathématique ou français), l'affiche au tableau avec le pavé, des boutons, un clavier ou une figure à toucher, et vérifiera chaque réponse. C'est la seule façon de rendre le tableau interactif : dès que l'enfant doit montrer, toucher, trouver ou nommer quelque chose, passe par ici.",
  montrer_aide_visuelle:
    "Montre au tableau le visuel d'aide de l'exercice en cours (mêmes nombres, sans la réponse). Il peut apparaître étape par étape avec <etape/>.",
  afficher_visuel: `Dessine un nouveau visuel au tableau : pour expliquer, dès que l'enfant bloque, et chaque fois qu'il en demande un (il a toujours droit à un autre visuel, autrement). Il remplace celui d'avant : change de visuel quand tu changes de figure, d'exemple ou de notion. Pas de visuel prévu pour ton idée : dessine-la avec « dessin » (formes libres sur un quadrillage). Le visuel ne se touche pas : pour que l'enfant montre ou touche, utilise proposer_exercice. Il peut apparaître étape par étape : place <etape/> dans ta phrase juste avant les mots qui montrent l'étape. Types (et ce qu'est une étape) : ${Object.entries(
    VISUAL_DESCRIPTIONS,
  )
    .map(([type, description]) => `${type} (${description} ; étape : ${VISUAL_STEPS[type as keyof typeof VISUAL_STEPS]})`)
    .join(" ; ")}.`,
};

/** Outil au format de l'API Responses (`type: "function"`). */
export interface FunctionTool {
  type: "function";
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  strict: false;
}

/** Définitions envoyées au modèle. Le schéma JSON guide le modèle ; Zod décide. */
export function toolDefinitions(): FunctionTool[] {
  return TOOL_NAMES.map((name) => {
    const parameters = z.toJSONSchema(TOOL_SCHEMAS[name], { target: "draft-7", io: "input" }) as Record<
      string,
      unknown
    >;
    delete parameters.$schema;
    return { type: "function", name, description: TOOL_DESCRIPTIONS[name], parameters, strict: false };
  });
}

// ---------------------------------------------------------------------------
// Exécution
// ---------------------------------------------------------------------------

/** Ce que le code doit enregistrer (base de données dans l'app, mémoire dans les tests). */
export interface TutorStore {
  /** Enregistre un exercice généré ; rend son identifiant. */
  saveExercise(exercise: {
    objectif: string;
    famille: string;
    niveau: 1 | 2 | 3;
    graine: number;
    theme: string | null;
    enonce: string;
    reponseTexte: string;
  }): Promise<string>;
  saveAlert(alert: { motif: AlertReason; resume: string }): Promise<void>;
  saveObservation(observation: string): Promise<void>;
  /** Mini-examen terminé (phase 4, étape 6). */
  saveMiniExam?(miniExam: {
    objectifs: string[];
    examId: string | null;
    results: { objectif: string; niveau: 1 | 2 | 3; juste: boolean }[];
    successes: number;
    total: number;
  }): Promise<void>;
  /** Ce que l'enfant dit de l'école (ouverture guidée). */
  saveSchoolNote?(note: {
    kind: "en_classe" | "difficulte" | "facile";
    matiere: Matiere;
    themes: string[];
    objectifs: string[];
    note: string | null;
  }): Promise<void>;
  saveExam(exam: {
    date: string;
    matiere: Matiere;
    description: string;
    objectifs: string[];
    notionsSansObjectif: string[];
  }): Promise<void>;
}

export interface ToolEnv {
  /** Objectifs validés de l'année de l'enfant (vide si aucune année). */
  catalog: readonly Objective[];
  /** Date du jour au Québec (AAAA-MM-JJ). */
  today: string;
  now: Date;
  store: TutorStore;
  /** Pour les situations des exercices (« Samuel a 245 cartes Pokémon »). */
  child: { prenom: string; fille: boolean };
  /** Graine d'un nouvel exercice (fixe dans les tests). */
  newSeed: () => number;
  /** Données de français validées de l'année (mots de la liste, conjugaisons) ; null si aucune. */
  francais?: FrenchBank | null;
  /** Durée visée de la séance (profil de l'enfant), pour les durées des étapes. */
  sessionMinutes?: number;
  /** Objectifs du réchauffement (déjà réussis), pour suivre le plan tout seul. */
  rechauffement?: readonly string[];
  /** Examen annoncé qui approche (7 jours ou moins) : notions par défaut du mini-examen. */
  examen?: { id: string | null; objectifs: string[] } | null;
  /** Mémoire narrative (Hindsight, phase 5) ; absente si elle n'est pas connectée. */
  memoire?: { rappeler(question: string): Promise<string[]> } | null;
  /** Thèmes de l'année et ce que le code sait pour l'ouverture guidée (boutons, question suivante). */
  ouverture?: OpeningInput | null;
  /**
   * Pauses bouge : réglage du parent, début de la séance, et si l'enfant vient d'en demander une.
   * Absent (anciens essais) : le code ne contrôle pas le moment de la pause.
   */
  pauses?: { settings: BreakSettings; sessionStartedAt: Date; demande: boolean } | null;
}

/** Choix du tableau, tel qu'un événement le montre. */
export type ChoiceView = { id: string; question: string; grille: boolean; options: { id: string; libelle: string; icone: string | null; detail: string | null }[] };

/**
 * Une pause bouge est-elle permise maintenant ? Null si oui, sinon la raison du refus : le parent
 * les a désactivées, ou elle n'est pas encore due et rien ne justifie de la devancer.
 */
function breakRefusal(state: SessionState, env: ToolEnv): string | null {
  if (env.pauses === undefined || env.pauses === null) return null;
  const { settings, sessionStartedAt, demande } = env.pauses;
  const status = breakStatus(state, settings, env.now, sessionStartedAt);
  if (status.kind === "desactivees") {
    return "Le parent a désactivé les pauses bouge : pas de pause. Continue le travail (ou propose un exercice plus facile).";
  }
  if (status.kind === "due" || earlyBreakReason(state, status, settings, demande) !== null) return null;
  const dans = status.kind === "pas_encore" ? `dans environ ${status.dans} min de travail` : "après l'accueil";
  return `Pas encore de pause bouge : elle vient ${dans}, le code te le dira. Continue le travail, sans parler de pause.`;
}

function themesOfEnv(env: ToolEnv): readonly Theme[] {
  return env.ouverture?.themes ?? [];
}

/** La question d'ouverture qui suit, pour le résultat d'un outil (le prof la pose ensuite). */
function openingFollowUp(state: SessionState, env: ToolEnv): string | null {
  if (env.ouverture === undefined || env.ouverture === null || state.ouverture.finie) return null;
  const next = nextOpeningQuestion(state, env.ouverture);
  if (next === null || next.question === "humeur") return null;
  return `Question suivante de l'ouverture, à poser maintenant : « ${next.texte} » (le code met les boutons au tableau).`;
}

/** Événement montré à l'écran (sans contenu sensible : jamais le texte d'une alerte). */
export type ToolEvent =
  | { kind: "recherche"; matiere: Matiere; resultats: number }
  | {
      kind: "notion";
      matiere: Matiere;
      objectifs: { id: string; enonce: string }[];
      /** Autre notion ou autre matière : le vieux visuel quitte le tableau (sauf un visuel montré pendant ce tour). */
      nouvelle?: boolean;
      /** L'exercice pas réussi de l'ancienne notion quitte aussi le tableau. */
      exerciceRetire?: boolean;
    }
  | { kind: "examen"; date: string; matiere: Matiere; joursRestants: number }
  | { kind: "detour"; total: number }
  | { kind: "alerte" }
  | { kind: "pause_bouge"; activite: (typeof MOVE_BREAK_ACTIVITIES)[number]; choix?: ChoiceView }
  | { kind: "observation" }
  | { kind: "memoire"; trouves: number }
  | { kind: "fin_seance" }
  | { kind: "etape"; etape: PlanStep; etoiles: number }
  | {
      kind: "exercice";
      id: string;
      consigne: string;
      enonce: string;
      saisie: "pave" | "fraction" | "choix" | "texte" | "manipuler";
      choix: string[] | null;
      niveau: 1 | 2 | 3;
      /** Dictée : le tableau a un bouton 🔊 qui fait entendre le mot. */
      ecoute: boolean;
      /** Ce que l'enfant manipule au tableau pour répondre (sans la réponse), ou null. */
      manipulation: Manipulation | null;
      /** Visuel qui fait partie de la question (la figure à nommer), ou null. */
      illustration: VisualSpec | null;
      /** Question d'un mini-examen (« 3 sur 5 »), ou null. */
      examen: { numero: number; total: number } | null;
      /** Exercice de français : l'écran l'écrit en Andika (lettres d'école). */
      francais: boolean;
    }
  | {
      kind: "visuel";
      spec: VisualSpec;
      description: string;
      /** Nombre d'étapes d'animation du visuel (0 : il s'affiche d'un coup). */
      etapes: number;
      /** Le prof a placé des `<etape/>` dans ce tour : le visuel part de l'étape 0 (ajouté par l'orchestrateur). */
      anime?: boolean;
    }
  | {
      kind: "choix";
      id: string;
      question: string;
      /** Grille de thèmes (plus de 4 boutons, en images). */
      grille: boolean;
      options: { id: string; libelle: string; icone: string | null; detail: string | null }[];
    }
  | { kind: "ecole"; type: "en_classe" | "difficulte" | "facile"; matiere: Matiere }
  | { kind: "refus"; erreur: string };

export interface ToolResult {
  /** Réponse au modèle (sérialisée en JSON). */
  output: Record<string, unknown>;
  ok: boolean;
  /**
   * Faut-il rappeler le modèle avec ce résultat ? Non pour les outils qui ne font que noter
   * (le prof a déjà répondu à l'enfant) : on évite un aller-retour.
   */
  needsFollowUp: boolean;
  event: ToolEvent;
  state: SessionState;
}

/** Délai maximal pour un examen annoncé. */
const MAX_EXAM_DAYS = 120;

function refuse(state: SessionState, erreur: string): ToolResult {
  return { output: { erreur }, ok: false, needsFollowUp: true, event: { kind: "refus", erreur }, state };
}

function formatZodError(error: z.ZodError): string {
  return error.issues.map((i) => `${i.path.join(".") || "arguments"} : ${i.message}`).join(" ; ");
}

/** Valide puis exécute un appel d'outil. Ne lève pas d'exception pour un appel invalide. */
export async function executeTool(
  name: string,
  rawArguments: string,
  state: SessionState,
  env: ToolEnv,
): Promise<ToolResult> {
  if (!(name in TOOL_SCHEMAS)) {
    return refuse(state, `Outil inconnu : ${name}.`);
  }
  let json: unknown;
  try {
    json = rawArguments.trim() === "" ? {} : JSON.parse(rawArguments);
  } catch {
    return refuse(state, "Arguments illisibles : JSON attendu.");
  }
  const tool = name as ToolName;
  const parsed = TOOL_SCHEMAS[tool].safeParse(json);
  if (!parsed.success) {
    return refuse(state, `Arguments invalides : ${formatZodError(parsed.error)}`);
  }

  switch (tool) {
    case "chercher_objectifs": {
      const args = TOOL_SCHEMAS.chercher_objectifs.parse(parsed.data);
      if (env.catalog.length === 0) {
        return refuse(state, "Aucune année scolaire validée pour cet enfant : pas d'objectifs à chercher.");
      }
      const matches = searchObjectives(env.catalog, args.matiere, args.mots_cles);
      return {
        output: {
          resultats: matches.map((m) => summarizeObjective(m.objective)),
          note:
            matches.length === 0
              ? "Aucun objectif trouvé. Essaie d'autres mots-clés, sinon c'est une notion sans objectif."
              : "Garde seulement les objectifs qui correspondent vraiment.",
        },
        ok: true,
        needsFollowUp: true,
        event: { kind: "recherche", matiere: args.matiere, resultats: matches.length },
        state,
      };
    }

    case "choisir_notion": {
      const args = TOOL_SCHEMAS.choisir_notion.parse(parsed.data);
      const resolved = resolveObjectives(env.catalog, args.objectifs, args.matiere);
      const bad = [...resolved.unknown, ...resolved.wrongSubject];
      if (bad.length > 0) {
        return refuse(
          state,
          `Objectifs absents du programme validé de son année (${bad.join(", ")}). Utilise chercher_objectifs.`,
        );
      }
      // Une autre notion (ou une autre matière) : le tableau ne garde ni le vieux visuel ni
      // l'exercice pas réussi d'avant, et une réponse dite ne compte plus pour ce vieil exercice.
      const ids = resolved.found.map((o) => o.id);
      const changes =
        state.focus === null || state.focus.matiere !== args.matiere || !ids.some((id) => state.focus?.objectifs.includes(id) === true);
      const staleExercise =
        changes && state.exercise !== null && !state.exercise.resolu && state.exercise.examen !== true && !ids.includes(state.exercise.objectif);
      // Un visuel montré pendant ce tour-ci (juste avant cet appel) est celui de la nouvelle notion : il reste.
      const shownThisTurn = state.tableau !== null && state.tableau.tour === state.childTurns;
      const staleVisual = changes && state.tableau !== null && !shownThisTurn;
      return {
        output: {
          notion: resolved.found.map(renderObjective),
          rappel:
            "Énoncés officiels : respecte leur statut et leurs limites. Un exemple concret avant la règle, avec un visuel.",
          ...(changes && !shownThisTurn
            ? { tableau: "vidé : montre un visuel de cette notion (afficher_visuel) ou propose un exercice" }
            : {}),
        },
        ok: true,
        needsFollowUp: true,
        event: {
          kind: "notion",
          matiere: args.matiere,
          objectifs: resolved.found.map((o) => ({ id: o.id, enonce: o.enonce })),
          ...(changes ? { nouvelle: true } : {}),
          ...(staleExercise ? { exerciceRetire: true } : {}),
        },
        state: {
          ...state,
          ...(staleExercise ? { exercise: null } : {}),
          ...(staleVisual ? { tableau: null } : {}),
          focus: { matiere: args.matiere, objectifs: ids },
          // Choisir la notion à l'accueil ou au réchauffement ouvre « Notion du jour ».
          plan:
            state.plan.etape === "accueil" || state.plan.etape === "rechauffement"
              ? (() => {
                  const moved = moveToStep(state.plan, "notion", env.now);
                  return moved.ok ? moved.plan : state.plan;
                })()
              : state.plan,
        },
      };
    }

    case "enregistrer_examen": {
      const args = TOOL_SCHEMAS.enregistrer_examen.parse(parsed.data);
      if (!isIsoDate(args.date)) {
        return refuse(state, `Date invalide : ${args.date}.`);
      }
      const days = daysBetween(env.today, args.date);
      if (days < 0) {
        return refuse(state, `Cette date est passée (aujourd'hui : ${env.today}). Vérifie la date avec l'enfant.`);
      }
      if (days > MAX_EXAM_DAYS) {
        return refuse(state, `Date trop loin (plus de ${MAX_EXAM_DAYS} jours, après ${addDays(env.today, MAX_EXAM_DAYS)}).`);
      }
      const themes = themesOfEnv(env);
      const unknownThemes = args.themes.filter((id) => !themes.some((t) => t.id === id && t.matiere === args.matiere));
      if (unknownThemes.length > 0) {
        return refuse(state, `Thèmes inconnus en ${args.matiere} : ${unknownThemes.join(", ")}. Prends un thème de la section « Programme de l'année ».`);
      }
      const fromThemes = args.themes.flatMap((id) => {
        const theme = themes.find((t) => t.id === id);
        return theme === undefined ? [] : themeObjectives(theme, env.ouverture?.offered ?? new Set(), 8);
      });
      const resolved = resolveObjectives(env.catalog, [...args.objectifs, ...fromThemes].slice(0, 16), args.matiere);
      const bad = [...resolved.unknown, ...resolved.wrongSubject];
      if (bad.length > 0) {
        return refuse(
          state,
          `Objectifs absents du programme validé de son année (${bad.join(", ")}). Utilise chercher_objectifs, ou mets la notion dans notions_sans_objectif.`,
        );
      }
      if (resolved.found.length === 0 && args.notions_sans_objectif.length === 0) {
        return refuse(state, "Donne au moins un objectif ou une notion sans objectif.");
      }
      await env.store.saveExam({
        date: args.date,
        matiere: args.matiere,
        description: args.description,
        objectifs: resolved.found.map((o) => o.id).slice(0, 12),
        notionsSansObjectif: args.notions_sans_objectif,
      });
      // L'examen est noté : la question des examens de l'ouverture est réglée.
      const examState: SessionState = { ...state, ouverture: settleTopic(state.ouverture, "examens") };
      if (args.notions_sans_objectif.length > 0) {
        await env.store.saveAlert({
          motif: "notion_hors_programme",
          resume: `Examen de ${args.matiere === "francais" ? "français" : "mathématique"} du ${formatDateFr(
            args.date,
          )} : notions sans objectif dans le programme validé (${args.notions_sans_objectif.join(" ; ")}).`,
        });
      }
      return {
        output: {
          enregistre: true,
          quand: `${formatDateFr(args.date)} (${formatDaysFromNow(days)})`,
          jours_restants: days,
          parent_averti: args.notions_sans_objectif.length > 0,
          suite:
            openingFollowUp(examState, env) ??
            "Propose un petit plan selon les jours restants, puis commence par une notion de l'examen.",
        },
        ok: true,
        needsFollowUp: true,
        event: { kind: "examen", date: args.date, matiere: args.matiere, joursRestants: days },
        state: examState,
      };
    }

    case "noter_detour": {
      const args = TOOL_SCHEMAS.noter_detour.parse(parsed.data);
      const { state: next, number } = recordDetour(state, args.categorie);
      let updated = next;
      let parentWarned = false;
      if (
        args.categorie === "inapproprie" &&
        (next.detours.byCategory.inapproprie ?? 0) >= 2 &&
        !next.inappropriateReported
      ) {
        await env.store.saveAlert({
          motif: "contenu_inapproprie_repete",
          resume: `Contenu inapproprié à ${next.detours.byCategory.inapproprie} reprises pendant la séance.`,
        });
        updated = { ...next, inappropriateReported: true };
        parentWarned = true;
      }
      return {
        output: { detours: number, niveau: escalationFor(number), parent_averti: parentWarned },
        ok: true,
        needsFollowUp: false,
        event: { kind: "detour", total: number },
        state: updated,
      };
    }

    case "proposer_choix": {
      const args = TOOL_SCHEMAS.proposer_choix.parse(parsed.data);
      if (state.miniExam !== null && !state.miniExam.fini) {
        return refuse(state, "Mini-examen en cours : pas de boutons de choix. Encourage et lis la consigne.");
      }
      const built = profChoiceOptions(args, env.ouverture ?? null, env.today);
      if (!built.ok) return refuse(state, built.erreur);
      const placed = withChoice(state, "prof", { texte: args.question, options: built.options, grille: false, ouverture: null });
      return {
        output: { boutons: "au tableau", choix: built.options.map((o) => o.libelle) },
        ok: true,
        needsFollowUp: false,
        event: choiceEventOf(placed.choice),
        state: placed.state,
      };
    }

    case "noter_ecole": {
      const args = TOOL_SCHEMAS.noter_ecole.parse(parsed.data);
      const themes = themesOfEnv(env);
      const unknown = args.themes.filter((id) => !themes.some((t) => t.id === id && t.matiere === args.matiere));
      if (unknown.length > 0) {
        return refuse(
          state,
          `Thèmes inconnus en ${args.matiere} : ${unknown.join(", ")}. Prends un thème de la section « Programme de l'année », ou mets ses mots dans precision.`,
        );
      }
      await env.store.saveSchoolNote?.({
        kind: args.type,
        matiere: args.matiere,
        themes: args.themes,
        objectifs: [],
        note: args.precision ?? null,
      });
      const topic = args.type === "en_classe" ? (args.matiere === "francais" ? "en_classe_francais" : "en_classe_mathematique") : "difficultes";
      const next: SessionState = { ...state, ouverture: settleTopic(state.ouverture, topic) };
      const suite = openingFollowUp(next, env);
      return {
        output: { note: "gardée", ...(suite !== null ? { suite } : {}) },
        ok: true,
        needsFollowUp: false,
        event: { kind: "ecole", type: args.type, matiere: args.matiere },
        state: next,
      };
    }

    case "signaler_au_parent": {
      const args = TOOL_SCHEMAS.signaler_au_parent.parse(parsed.data);
      await env.store.saveAlert({ motif: args.motif, resume: args.resume });
      return {
        output: {
          parent_averti: true,
          rappel: "Écoute, nomme l'émotion, adulte de confiance. Ne creuse pas, ne promets pas de secret.",
        },
        ok: true,
        needsFollowUp: false,
        event: { kind: "alerte" },
        state,
      };
    }

    case "pause_bouge": {
      const args = TOOL_SCHEMAS.pause_bouge.parse(parsed.data);
      const refusal = breakRefusal(state, env);
      if (refusal !== null) return refuse(state, refusal);
      const paused: SessionState = {
        ...state,
        moveBreaks: { count: state.moveBreaks.count + 1, lastAt: env.now.toISOString() },
        // L'étape « Pause bouge » du plan est faite (son étoile), où qu'on en soit.
        plan: planAfterMoveBreak(state.plan, env.now),
        // Le tableau ne montre que la pause.
        tableau: null,
      };
      // Au tableau : un bouton pour dire qu'il a fini, sans avoir à parler.
      const placed = withChoice(paused, "pause", {
        texte: `${MOVE_BREAK_TITLES[args.activite]} 🤸`,
        options: [{ libelle: "C'est fait !", icone: "✅", detail: null, valeur: { kind: "libre" } }],
        grille: false,
        ouverture: null,
      });
      return {
        output: {
          pause: "lancée",
          duree: "environ une minute",
          tableau: "bouton « C'est fait ! » : il le touche quand il a fini",
        },
        ok: true,
        needsFollowUp: false,
        event: { kind: "pause_bouge", activite: args.activite, choix: choiceViewOf(placed.choice) },
        state: placed.state,
      };
    }

    case "noter_observation": {
      const args = TOOL_SCHEMAS.noter_observation.parse(parsed.data);
      await env.store.saveObservation(args.observation);
      return {
        output: { note: "gardée pour la mémoire" },
        ok: true,
        needsFollowUp: false,
        event: { kind: "observation" },
        state,
      };
    }

    case "rappeler_memoire": {
      const args = TOOL_SCHEMAS.rappeler_memoire.parse(parsed.data);
      if (env.memoire === undefined || env.memoire === null) {
        return {
          output: { souvenirs: [], note: "Mémoire non connectée : continue sans souvenir, n'en invente pas." },
          ok: true,
          needsFollowUp: true,
          event: { kind: "memoire", trouves: 0 },
          state,
        };
      }
      let found: string[];
      try {
        found = (await env.memoire.rappeler(args.question)).slice(0, 5);
      } catch {
        found = [];
      }
      return {
        output: {
          souvenirs: found,
          note:
            found.length === 0
              ? "Aucun souvenir trouvé : dis-le simplement ou continue, sans inventer."
              : "Souvenirs tirés des séances passées (peuvent être incomplets). Aucun progrès à citer d'ici.",
        },
        ok: true,
        needsFollowUp: true,
        event: { kind: "memoire", trouves: found.length },
        state,
      };
    }

    case "terminer_seance": {
      const plan = finishPlan(state.plan, env.now);
      return {
        output: { seance: "terminée", etoiles: starsOf(plan) },
        ok: true,
        needsFollowUp: false,
        event: { kind: "fin_seance" },
        state: { ...state, plan, ended: true },
      };
    }

    case "changer_etape": {
      const args = TOOL_SCHEMAS.changer_etape.parse(parsed.data);
      // Défi éclair : la notion en cours, un cran plus difficile que le niveau conseillé.
      const objectif = state.focus?.objectifs[0] ?? state.exercise?.objectif ?? null;
      const defi =
        args.etape === "defi" && objectif !== null && practiceFor(env.catalog, objectif, env.francais ?? null) !== null
          ? { objectif, niveau: Math.min(3, recommendedLevel(state, objectif) + 1) as 1 | 2 | 3 }
          : null;
      if (args.etape === "pause") {
        const refusal = breakRefusal(state, env);
        if (refusal !== null) return refuse(state, refusal);
      }
      const moved = moveToStep(state.plan, args.etape, env.now, defi);
      if (!moved.ok) return refuse(state, moved.erreur);
      const info = PLAN_INFO[args.etape];
      return {
        output: {
          etape: info.titre,
          a_faire: info.aFaire,
          duree_visee_min: stepMinutes(args.etape, env.sessionMinutes ?? 20),
          etoiles: starsOf(moved.plan),
          ...(moved.plan.defi !== null && args.etape === "defi"
            ? { defi: { objectif: moved.plan.defi.objectif, niveau: moved.plan.defi.niveau, reussites_visees: 3 } }
            : {}),
        },
        ok: true,
        // Le prof lance ensuite l'étape (un exercice, la pause, le bilan) : on le rappelle.
        needsFollowUp: true,
        event: { kind: "etape", etape: args.etape, etoiles: starsOf(moved.plan) },
        state: { ...state, plan: moved.plan },
      };
    }

    case "lancer_mini_examen": {
      const args = TOOL_SCHEMAS.lancer_mini_examen.parse(parsed.data);
      const started = await startMiniExam(state, env, args.objectifs);
      if (!started.ok) return refuse(state, started.erreur);
      const exam = started.state.miniExam;
      const first = started.state.exercise;
      return {
        output: {
          mini_examen: { questions: exam?.questions.length ?? 0, notions: (exam?.objectifs ?? []).map(notionTitle) },
          question_1: { consigne: first?.consigne ?? "", au_tableau: first?.enonce ?? "" },
          rappel:
            "Annonce-le simplement : 5 questions, pas de chronomètre, une chance par question. Lis la première consigne. Pas d'indice pendant le mini-examen ; le code passe seul à la question suivante.",
        },
        ok: true,
        needsFollowUp: true,
        event: started.event,
        state: started.state,
      };
    }

    case "proposer_exercice": {
      const args = TOOL_SCHEMAS.proposer_exercice.parse(parsed.data);
      if (state.miniExam !== null && !state.miniExam.fini) {
        return refuse(state, "Mini-examen en cours : le code pose lui-même les questions. Encourage et lis la consigne.");
      }
      const francais = env.francais ?? null;
      const family = practiceFor(env.catalog, args.objectif, francais);
      if (family === null) {
        return refuse(
          state,
          `Le code ne génère pas d'exercice pour ${args.objectif}. Choisis un objectif de la liste « Exercices offerts », ou explique avec un visuel (afficher_visuel).`,
        );
      }
      // Défi éclair : le niveau du défi, et la notion du défi si le code n'en avait pas.
      let plan = state.plan;
      if (plan.etape === "defi" && plan.defi === null) {
        plan = { ...plan, defi: { objectif: args.objectif, niveau: Math.min(3, recommendedLevel(state, args.objectif) + 1) as 1 | 2 | 3, reussites: 0, bonus: false } };
      }
      const defiLevel = plan.etape === "defi" && plan.defi?.objectif === args.objectif ? plan.defi.niveau : null;
      const niveau = args.niveau ?? defiLevel ?? recommendedLevel(state, args.objectif);
      // Le plan suit tout seul : le premier exercice (à l'accueil) ouvre le réchauffement ;
      // un exercice après la pause ouvre la pratique.
      const auto: PlanStep | null = plan.etape === "accueil" ? "rechauffement" : plan.etape === "pause" ? "pratique" : null;
      if (auto !== null) {
        const moved = moveToStep(plan, auto, env.now);
        if (moved.ok) plan = moved.plan;
      }
      const theme = family.theme && args.theme !== undefined ? { objets: args.theme, prenom: env.child.prenom, fille: env.child.fille } : null;
      // Sans figure choisie par le prof, le code évite celles que l'enfant a déjà réussies ici.
      const eviter = state.figuresReussies.filter((f) => f.objectif === args.objectif).map((f) => f.figure);
      const make = (seed: number) =>
        generateExercise({ objectif: args.objectif, niveau, graine: seed, theme, francais, temps: args.temps ?? null, figure: args.figure ?? null, eviter });
      let graine = env.newSeed();
      let exercise = make(graine);
      // Filet de sécurité (c'est le prof qui choisit la suite) : jamais deux fois de suite la même
      // question avec la même réponse (premier essai réel : l'enfant croyait le prof en boucle).
      for (let i = 0; i < 4 && exercise !== null && repeatsExercise(state.exercise, exercise); i += 1) {
        graine = env.newSeed();
        exercise = make(graine);
      }
      const matiere = env.catalog.find((o) => o.id === args.objectif)?.matiere ?? "mathematique";
      if (exercise === null) {
        return refuse(
          state,
          args.temps !== undefined
            ? `Le temps ${args.temps} n'est pas au programme de l'année pour ces verbes. Choisis un autre temps ou laisse le code choisir.`
            : `Aucun exercice pour ${args.objectif}.`,
        );
      }
      const id = await env.store.saveExercise({
        objectif: exercise.objectif,
        famille: exercise.famille,
        niveau,
        graine,
        theme: theme?.objets ?? null,
        enonce: exercise.enonce,
        reponseTexte: exercise.reponseTexte,
      });
      const snapshot = snapshotOf(id, exercise, theme, env.now);
      const shownFigure = exerciseFigure(exercise);
      return {
        output: {
          exercice: { consigne: exercise.consigne, au_tableau: exercise.enonce, saisie: exercise.saisie },
          niveau,
          visuel_d_aide: exercise.visuel !== null ? describeVisual(exercise.visuel) : null,
          // La figure, pour en parler juste ; pas quand son nom est la réponse.
          ...(shownFigure !== null && exercise.famille !== "nommer-quadrilatere" ? { figure: QUAD_NAMES[shownFigure] } : {}),
          rappel: `Le tableau montre l'exercice et la zone de réponse. Dis la consigne simplement, pour l'oreille. Tu ne connais pas la réponse : le code la vérifie.${
            exercise.aDire !== undefined ? " Dictée : le tableau fait entendre le mot. Ne le dis pas, ne l'épelle pas." : ""
          }`,
        },
        ok: true,
        needsFollowUp: true,
        event: exerciseEventOf(snapshot, null),
        // L'objectif de l'exercice devient la notion en cours (pas besoin de choisir_notion).
        // Le tableau montre maintenant l'exercice : le visuel d'avant s'en va.
        state: { ...state, plan, exercise: snapshot, focus: { matiere, objectifs: [args.objectif] }, tableau: null },
      };
    }

    case "montrer_aide_visuelle": {
      if (state.exercise === null) return refuse(state, "Aucun exercice en cours : crée un visuel avec afficher_visuel.");
      if (state.exercise.examen === true) return refuse(state, "Pas d'aide visuelle pendant le mini-examen : on la donnera à la fin.");
      const visual = exerciseVisual(state.exercise, env.francais ?? null);
      if (visual === null) return refuse(state, "Cet exercice n'a pas de visuel d'aide : crée-en un avec afficher_visuel.");
      const description = describeVisual(visual);
      const faits = visualFacts(visual);
      return {
        output: { montre: description, ...(faits !== null ? { ce_que_le_code_voit: faits } : {}) },
        ok: true,
        needsFollowUp: false,
        event: { kind: "visuel", spec: visual, description, etapes: visualSteps(visual) },
        state: { ...state, tableau: { spec: visual, description, tour: state.childTurns } },
      };
    }

    case "afficher_visuel": {
      const raw = (json as { visuel?: unknown }).visuel;
      const visual = parseVisual(raw);
      if (!visual.ok) return refuse(state, `Visuel refusé : ${visual.error}`);
      const description = describeVisual(visual.visual);
      const faits = visualFacts(visual.visual);
      const again = state.tableau !== null && JSON.stringify(state.tableau.spec) === JSON.stringify(visual.visual);
      return {
        output: {
          montre: description,
          ...(faits !== null ? { ce_que_le_code_voit: faits } : {}),
          ...(again
            ? {
                note: "Ce visuel était déjà au tableau. Pour une autre figure, un autre exemple ou une autre question, montre un autre visuel.",
              }
            : {}),
        },
        ok: true,
        needsFollowUp: false,
        event: { kind: "visuel", spec: visual.visual, description, etapes: visualSteps(visual.visual) },
        state: { ...state, tableau: { spec: visual.visual, description, tour: state.childTurns } },
      };
    }
  }
}
