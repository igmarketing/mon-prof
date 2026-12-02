import type { Objective, Theme } from "@mon-prof/curriculum";
import type { FrenchBank } from "@mon-prof/exercises";
import { daysBetween, formatDateFr, formatDaysFromNow, quebecTime, schoolYearOf } from "./calendar";
import { type ChildSheet, firstNameMentions, renderChildSheet } from "./child";
import { renderObjective } from "./objectives";
import { renderMiniExam } from "./exam";
import { type DueReview, renderDueReviews } from "./mastery";
import { renderInsights, renderRecentSessions, renderSchoolNotes } from "./learner";
import { type MemoryNote, renderMemories } from "./memory";
import { type OpeningInput, renderOpening } from "./opening";
import { type BreakSettings, breakStatus, renderBreakStatus } from "./breaks";
import { DEFI_REUSSITES, HUMEUR_INFO, PLAN_INFO, planSteps, starsOf, stepMinutes } from "./plan";
import { renderExercise, renderOfferedExercises } from "./practice";
import { renderSucceededFigures, visualFacts } from "./board";
import { escalationFor, type Matiere, type OpeningQuestionKey, type SessionState } from "./state";

/**
 * Contexte envoyé au modèle à chaque tour (couches 7 à 12 de docs/prof-personnalite.md),
 * du plus stable au plus changeant pour profiter du cache du modèle :
 *
 * 1. fiche de l'enfant (stable pour l'enfant) ;
 * 2. mémoire, où il en est (date, examens, progrès), notion en cours, plan (stables pour la séance) ;
 * 3. historique de la séance (s'allonge à la fin seulement) ;
 * 4. état du moment (change à chaque tour), juste avant le dernier message de l'enfant.
 */

/** Formes de message de l'API Responses utilisées par le prof (pas de rôle `system`). */
export type ContentPart =
  | { type: "input_text"; text: string }
  | { type: "input_image"; image_url: string; detail?: "auto" | "low" | "high" };

export type ModelInputItem =
  | { role: "user" | "developer"; content: string | ContentPart[] }
  | { role: "assistant"; content: string }
  | { type: "function_call"; call_id: string; name: string; arguments: string }
  | { type: "function_call_output"; call_id: string; output: string }
  | ({ type: "reasoning" } & Record<string, unknown>);

export interface HistoryMessage {
  /** `note` : ce que le code a mis au tableau à ce moment (visuel, exercice, vérification). */
  role: "user" | "assistant" | "note";
  text: string;
}

/**
 * Note d'historique d'un outil du tour (événement enregistré), pour que le prof sache ce qu'il a
 * déjà montré et ce que le code a vérifié. Null pour les autres outils. Jamais la bonne réponse.
 */
export function historyNoteOf(event: unknown): string | null {
  if (typeof event !== "object" || event === null) return null;
  const e = event as Record<string, unknown>;
  const text = (key: string) => (typeof e[key] === "string" ? (e[key] as string) : null);
  switch (e.kind) {
    case "visuel":
      return text("description") === null ? null : `visuel montré : ${text("description")}`;
    case "exercice":
      return text("enonce") === null ? null : `exercice posé : « ${text("enonce")} »`;
    case "verification":
      return e.juste === true ? "réponse vérifiée par le code : JUSTE" : "réponse vérifiée par le code : pas encore juste";
    case "notion":
      return e.nouvelle === true ? "nouvelle notion : le vieux visuel a quitté le tableau" : null;
    case "pause_bouge":
      return "pause bouge : le tableau ne montre qu'elle";
    default:
      return null;
  }
}

export interface UpcomingExam {
  /** Identifiant en base (pour relier un mini-examen à l'examen qu'il prépare). */
  id?: string;
  date: string;
  matiere: Matiere;
  description: string;
  objectifs: Objective[];
  notionsSansObjectif: string[];
}

export type LatestInput =
  | { kind: "start" }
  | { kind: "message"; text: string; image?: string | undefined };

export interface TurnContextInput {
  child: ChildSheet;
  /** Date du jour au Québec (AAAA-MM-JJ) et moment présent. */
  today: string;
  now: Date;
  sessionStartedAt: Date;
  state: SessionState;
  exams: UpcomingExam[];
  /** Objectifs de la notion en cours (état `focus`, résolus dans le catalogue). */
  focus: Objective[];
  /** Objectifs validés de l'année (pour la liste des exercices offerts). */
  catalog: readonly Objective[];
  /** Données de français validées de l'année (exercices de français offerts seulement si présentes). */
  francais?: FrenchBank | null;
  /** Réchauffement : objectifs déjà réussis du premier coup un autre jour (phase 4, étape 5). */
  rechauffement?: readonly { id: string; titre: string }[];
  /** L'enfant vient de répondre à l'exercice en cours (vérifié par le code avant ce tour). */
  justAnswered: boolean;
  /** Faits de progrès calculés par le code (vide tant que les exercices n'existent pas). */
  progressFacts: string[];
  /** Révisions dues (maîtrise FSRS calculée par le code, phase 5). */
  revisions?: readonly DueReview[];
  /** Mémoire narrative (Hindsight, phase 5) : ce que le prof sait de l'enfant, par thème. */
  memories: readonly MemoryNote[];
  history: HistoryMessage[];
  latest: LatestInput;
  /**
   * Ce que le code sait pour guider l'enfant (demande du parent, 2 décembre 2026) : thèmes du
   * programme de l'année, ce qu'il dit de l'école, forces et difficultés observées, dernières
   * séances, propositions du jour. Absent = sections omises (anciens essais).
   */
  ouverture?: OpeningInput | null;
  /** Ce tour-ci : un bouton touché (ce qu'il veut dire), ou une réponse libre à la question d'ouverture en cours. */
  ouvertureTour?: { bouton: string | null; voiceAnswerTo: OpeningQuestionKey | "humeur" | null };
}

/** Réglage des pauses bouge tiré de la fiche de l'enfant. */
export function breakSettingsOf(child: Pick<ChildSheet, "moveBreaks" | "breakEveryMinutes">): BreakSettings {
  return { enabled: child.moveBreaks, everyMinutes: child.breakEveryMinutes };
}

/** Nombre de messages de l'historique envoyés en entier. */
export const HISTORY_LIMIT = 30;

/**
 * Le prénom revient au plus une fois toutes les NAME_EVERY_REPLIES réponses du prof (salutation
 * du code comprise) : on ne dit pas le nom de quelqu'un à chaque phrase (demande du parent,
 * 2 décembre 2026).
 */
export const NAME_EVERY_REPLIES = 5;

/** Ligne de l'état du moment sur le prénom, calculée sur les dernières réponses du prof. */
export function renderNameUse(child: Pick<ChildSheet, "firstName">, history: readonly HistoryMessage[]): string | null {
  const replies = history.filter((m) => m.role === "assistant").slice(-(NAME_EVERY_REPLIES - 1));
  if (replies.length === 0) return null;
  const withName = replies.filter((m) => firstNameMentions(m.text, child.firstName) > 0).length;
  if (withName > 0) return "- Son prénom : tu l'as dit il y a peu. Cette fois, dis seulement « tu », sans son prénom.";
  return replies.length >= NAME_EVERY_REPLIES - 1
    ? "- Son prénom : pas dit récemment. Tu peux le dire une fois, pour fêter une vraie réussite ou ramener son attention."
    : null;
}

const MATIERE_LABEL: Record<Matiere, string> = { francais: "Français", mathematique: "Mathématique" };

function minutesBetween(from: Date, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / 60_000));
}

const STATUT_COURT: Record<string, string> = {
  appropriation: "nouveau",
  appropriation_et_consolidation: "nouveau",
  consolidation: "consolidation",
  reutilisation: "déjà vu",
  avec_intervention: "avec aide",
  seul_fin_annee: "seul à la fin de l'année",
};

/** Objectifs listés par thème (les autres : chercher_objectifs). */
export const PROGRAMME_OBJECTIVES_PER_THEME = 6;

/**
 * Programme de l'année, par thème : ce que l'enfant doit apprendre cette année. Les objectifs
 * avec des exercices du code d'abord ; énoncés officiels abrégés (le détail : chercher_objectifs).
 */
export function renderProgramme(themes: readonly Theme[], offered: ReadonlySet<string>): string[] {
  if (themes.length === 0) return [];
  const lines = [
    "",
    "# Programme de l'année (ce qu'il doit apprendre cette année, d'après les documents officiels)",
    "",
    "Thèmes [identifiant] pour proposer_choix, noter_ecole et enregistrer_examen. Énoncés abrégés : le détail d'un objectif avec chercher_objectifs.",
  ];
  for (const matiere of ["mathematique", "francais"] as const) {
    const own = themes.filter((t) => t.matiere === matiere);
    if (own.length === 0) continue;
    lines.push("", `## ${matiere === "mathematique" ? "Mathématique" : "Français"}`);
    for (const t of own) {
      const withExercises = t.objectifs.filter((o) => offered.has(o.id));
      const ordered = [...withExercises, ...t.objectifs.filter((o) => !offered.has(o.id))];
      lines.push(
        `- ${t.icone} ${t.libelle} [${t.id}] : ${t.objectifs.length} objectif${t.objectifs.length > 1 ? "s" : ""}${
          withExercises.length > 0 ? `, dont ${withExercises.length} avec exercices du code` : ", sans exercice du code (explique avec des visuels)"
        }.`,
      );
      for (const o of ordered.slice(0, PROGRAMME_OBJECTIVES_PER_THEME)) {
        // L'énoncé seul ; son titre seulement s'il est trop court pour être compris (« par bonds »).
        const text = o.enonce.length < 40 ? [...o.contexte.slice(-1), o.enonce].join(" › ") : o.enonce;
        lines.push(`  - [${o.id}] ${text.length > 110 ? `${text.slice(0, 109)}…` : text} (${STATUT_COURT[o.statut] ?? o.statut})`);
      }
      if (ordered.length > PROGRAMME_OBJECTIVES_PER_THEME) lines.push(`  - (+${ordered.length - PROGRAMME_OBJECTIVES_PER_THEME} autres)`);
    }
  }
  return lines;
}

/** Section 2 : mémoire, où il en est, notion en cours, plan. */
export function renderSessionContext(input: TurnContextInput): string {
  const lines: string[] = [];

  lines.push(...renderMemories(input.memories));

  lines.push("", "# Où il en est", "");
  lines.push(`- Date du jour : ${formatDateFr(input.today)} (année scolaire ${schoolYearOf(input.today)}).`);
  if (input.exams.length === 0) {
    lines.push("- Examens à venir : aucun d'annoncé.");
  } else {
    lines.push("- Examens à venir (priorité aux notions de l'examen le plus proche) :");
    for (const exam of input.exams) {
      const days = daysBetween(input.today, exam.date);
      lines.push(
        `  - ${MATIERE_LABEL[exam.matiere]}, ${formatDateFr(exam.date)} (${formatDaysFromNow(days)}) : « ${exam.description} »`,
      );
      for (const o of exam.objectifs) lines.push(`    ${renderObjective(o)}`);
      if (days <= 7 && exam.objectifs.length > 0) {
        lines.push("    → L'examen approche : propose un mini-examen de 5 questions (lancer_mini_examen) sur ces notions, à la place du défi éclair.");
      }
      if (exam.notionsSansObjectif.length > 0) {
        lines.push(`    - Sans objectif du programme : ${exam.notionsSansObjectif.join(" ; ")}`);
      }
    }
  }
  if (input.progressFacts.length === 0) {
    lines.push("- Faits de progrès : aucun pour l'instant. Ne cite aucun progrès passé.");
  } else {
    lines.push("- Faits de progrès (les seuls que tu peux citer) :", ...input.progressFacts.map((f) => `  - ${f}`));
  }
  lines.push(...renderDueReviews(input.revisions ?? [], input.today), "- Devoirs et plan de travail : aucun de connu.");

  const ouverture = input.ouverture ?? null;
  if (ouverture !== null) {
    const themeLabel = (id: string) => ouverture.themes.find((t) => t.id === id)?.libelle ?? id;
    lines.push(
      ...renderSchoolNotes(ouverture.notes, input.today, themeLabel),
      ...renderInsights(ouverture.insights),
      ...renderRecentSessions(ouverture.recent, input.today, ouverture.titleOf),
      ...renderProgramme(ouverture.themes, ouverture.offered),
    );
  }

  const choixDuJour = input.state.choixDuJour;
  if (choixDuJour !== null) {
    const byId = new Map(input.catalog.map((o) => [o.id, o]));
    lines.push(
      "",
      "# Choix du jour (choisi avec lui à l'ouverture)",
      "",
      `« ${choixDuJour.libelle} » (${choixDuJour.matiere === "francais" ? "français" : "mathématique"}). Après le réchauffement, la notion du jour, la pratique et le défi portent là-dessus (sauf s'il demande autre chose). Objectifs :`,
      ...choixDuJour.objectifs.slice(0, 6).map((id) => {
        const o = byId.get(id);
        return o === undefined ? `- [${id}]` : renderObjective(o);
      }),
    );
  }

  lines.push("", "# Notion en cours", "");
  if (input.focus.length === 0) {
    lines.push("Aucune pour l'instant : l'ouverture de la séance mène au choix du jour (c'est toi qui proposes).");
  } else {
    lines.push(...input.focus.map(renderObjective));
  }

  const examObjectives = new Set(input.exams.flatMap((e) => e.objectifs.map((o) => o.id)));
  lines.push(...renderOfferedExercises(input.catalog, examObjectives, input.francais ?? null));

  lines.push(
    "",
    "# Plan de séance",
    "",
    `Chaque séance suit les mêmes ${planSteps(input.child.moveBreaks).length} étapes (séance d'environ ${input.child.sessionMinutes} minutes). Le code tient l'étape en cours ; passe à la suivante avec changer_etape. C'est toi qui guides : tu proposes, il choisit parmi tes propositions (boutons au tableau).`,
    ...planSteps(input.child.moveBreaks).map(
      (step, i) => `${i + 1}. ${PLAN_INFO[step].titre} (${stepMinutes(step, input.child.sessionMinutes)} min) : ${PLAN_INFO[step].aFaire}.`,
    ),
    "",
    "Réchauffement (déjà réussi un autre jour, au niveau 1 pour un succès rapide) :",
    ...(input.rechauffement !== undefined && input.rechauffement.length > 0
      ? input.rechauffement.map((r) => `- [${r.id}] ${r.titre}`)
      : ["- Rien encore : un premier exercice facile (niveau 1) sur ce qu'il veut pratiquer, avec proposer_exercice."]),
  );
  return lines.join("\n");
}

/** Section 4 : état du moment, calculé par le code à chaque tour. */
export function renderMomentState(input: TurnContextInput): string {
  const { state, now } = input;
  const elapsed = minutesBetween(input.sessionStartedAt, now);
  const breaks = breakStatus(state, breakSettingsOf(input.child), now, input.sessionStartedAt);
  const plan = state.plan;
  const steps = planSteps(input.child.moveBreaks);
  const stepIndex = Math.max(0, steps.indexOf(plan.etape));
  const inStep = minutesBetween(plan.depuis === null ? input.sessionStartedAt : new Date(plan.depuis), now);
  const target = stepMinutes(plan.etape, input.child.sessionMinutes);
  // La pause bouge vient quand le code la dit due, pas à sa place dans le plan : sinon, on la saute.
  const following = steps[stepIndex + 1];
  const next = following === "pause" && breaks.kind !== "due" ? steps[stepIndex + 2] : following;
  const pauses = input.child.moveBreaks;
  const lines = [
    "# État du moment",
    "",
    `- Heure : ${quebecTime(now)}. Séance commencée depuis ${elapsed} min (visée : ${input.child.sessionMinutes} min).`,
    `- Étape du plan : ${stepIndex + 1} sur ${steps.length}, ${PLAN_INFO[plan.etape].titre}, depuis ${inStep} min (visée : ${target} min). À faire : ${PLAN_INFO[plan.etape].aFaire}.${
      inStep >= target && next !== undefined && !state.ended && (plan.etape !== "accueil" || state.ouverture.finie)
        ? ` Il est temps de passer à « ${PLAN_INFO[next].titre} » (changer_etape), sauf s'il est en plein élan.`
        : ""
    }`,
    `- Étoiles de la séance : ${starsOf(plan)} (étapes faites : ${plan.faites.length > 0 ? plan.faites.map((s) => PLAN_INFO[s].titre).join(", ") : "aucune"}).`,
    ...(plan.etape === "defi" && plan.defi !== null
      ? [
          `- Défi éclair : ${plan.defi.reussites} réussite${plan.defi.reussites > 1 ? "s" : ""} sur ${DEFI_REUSSITES}, niveau ${plan.defi.niveau} [${plan.defi.objectif}]${
            plan.defi.bonus ? " ; défi réussi : étoile bonus gagnée, fête-le !" : ""
          }.`,
        ]
      : []),
    state.humeur === null
      ? plan.etape === "accueil"
        ? "- Météo de l'humeur : pas encore choisie (le tableau la lui demande)."
        : "- Météo de l'humeur : pas choisie."
      : `- Météo de l'humeur : ${HUMEUR_INFO[state.humeur].icone} ${HUMEUR_INFO[state.humeur].libelle} ; ${HUMEUR_INFO[state.humeur].consigne}.`,
    renderBreakStatus(breaks, state.moveBreaks.count),
    `- Erreurs de suite : ${state.consecutiveErrors}. Réussites de suite : ${state.consecutiveSuccesses}.`,
    `- Détours depuis le début : ${state.detours.total}. S'il sort du sujet à ce tour-ci : ${escalationFor(
      state.detours.total + 1,
    )}`,
    state.recentPraise.length > 0
      ? `- Tes dernières formules d'encouragement : ${state.recentPraise.join(", ")}. Varie.`
      : "- Tes dernières formules d'encouragement : aucune.",
  ];
  const nameUse = renderNameUse(input.child, input.history);
  if (nameUse !== null) lines.push(nameUse);
  // Signaux de décrochage comptés par le code (docs/tdah-pedagogie.md, « Signaux à surveiller »).
  if (state.consecutiveErrors >= 3) {
    lines.push("- Signal : 3 erreurs de suite. Change de représentation : un autre visuel ou une manipulation.");
  } else if (state.consecutiveErrors === 2) {
    lines.push("- Signal : 2 erreurs de suite. Simplifie : le code baisse le niveau conseillé d'un cran.");
  }
  if (state.signaux.jeSaisPas >= 2) {
    lines.push(
      `- Signal de décrochage : « je sais pas » répétés. Nomme-le doucement, offre deux choix (${pauses ? "plus facile ou pause bouge" : "plus facile ou un autre genre d'exercice"}).`,
    );
  }
  if (state.signaux.rapides >= 2) {
    lines.push(
      `- Signal de décrochage : réponses au hasard, très rapides. Ralentis et ${pauses ? "propose une pause bouge" : "propose un exercice plus facile"}.`,
    );
  }
  if (elapsed >= input.child.sessionMinutes) {
    lines.push(
      `- La durée visée est atteinte : fais le bilan sur une réussite. Il dit ce qu'il a appris ; nomme un progrès réel et ses ${starsOf(plan)} étoiles ; donne un avant-goût de la prochaine fois, puis appelle terminer_seance.`,
    );
  }
  if (state.ended) {
    lines.push("- La séance est terminée. Si l'enfant parle encore, réponds brièvement et dis au revoir.");
  }
  const tour = input.ouvertureTour ?? { bouton: null, voiceAnswerTo: null };
  const opening = input.ouverture !== undefined && input.ouverture !== null ? renderOpening(state, input.ouverture, tour) : [];
  lines.push(...opening);
  if (opening.length === 0 && tour.bouton !== null) lines.push(`- ${tour.bouton}`);
  if (state.choix !== null && state.choix.source === "prof") {
    lines.push(`- Tes boutons au tableau : « ${state.choix.question} » (${state.choix.options.map((o) => o.libelle).join(" · ")}).`);
  }
  if (state.choix !== null && state.choix.source === "pause") {
    lines.push("- Pause bouge en cours : le tableau montre le bouton « ✅ C'est fait ! ». Guide le mouvement ; il le touche quand il a fini.");
  }
  lines.push(renderBoard(state));
  const figures = renderSucceededFigures(state);
  if (figures !== null) lines.push(figures);
  lines.push(...renderMiniExam(state));
  lines.push(...renderExercise(state, input.justAnswered));
  return lines.join("\n");
}

/**
 * Ce qui est au tableau en ce moment, tenu par le code (première séance réelle, 2 décembre 2026 :
 * le prof ne le savait pas, redessinait le même rectangle et parlait d'un losange qu'on ne voyait pas).
 */
export function renderBoard(state: SessionState): string {
  const ex = state.exercise;
  const withExercise = ex !== null && !ex.resolu ? " ; en dessous, l'exercice en cours" : "";
  if (state.tableau !== null) {
    const facts = visualFacts(state.tableau.spec);
    return `- Au tableau en ce moment : ${state.tableau.description}${withExercise}.${
      facts !== null ? ` Ce que le code voit (exact, appuie-toi là-dessus) : ${facts}` : ""
    } Ce visuel ne se touche pas ; ne le redessine pas. Autre figure, exemple, question ou notion : un autre visuel. Il doit toucher ou trouver quelque chose : proposer_exercice.`;
  }
  if (ex !== null && !ex.resolu) return "- Au tableau en ce moment : l'exercice en cours (voir « Exercice en cours »).";
  return state.plan.etape === "notion"
    ? "- Au tableau en ce moment : aucun visuel. Explique avec un visuel (afficher_visuel)."
    : "- Au tableau en ce moment : aucun visuel.";
}

/** Nombre de messages de l'enfant et du prof gardés ; les notes du tableau entre eux suivent. */
function recentHistory(history: readonly HistoryMessage[]): { kept: HistoryMessage[]; dropped: number } {
  let count = 0;
  let start = history.length;
  while (start > 0 && count < HISTORY_LIMIT) {
    start -= 1;
    if (history[start]?.role !== "note") count += 1;
  }
  const dropped = history.slice(0, start).filter((m) => m.role !== "note").length;
  return { kept: history.slice(start), dropped };
}

/** Messages de la requête (le texte des consignes fixes va dans `instructions`). */
export function buildTurnInput(input: TurnContextInput): ModelInputItem[] {
  const items: ModelInputItem[] = [
    { role: "developer", content: renderChildSheet(input.child) },
    { role: "developer", content: renderSessionContext(input) },
  ];
  const { kept: history, dropped } = recentHistory(input.history);
  if (dropped > 0) {
    items.push({ role: "developer", content: `(${dropped} messages plus anciens de la séance ne sont pas montrés.)` });
  }
  for (const m of history) {
    if (m.role === "note") items.push({ role: "developer", content: `(Tableau : ${m.text})` });
    else items.push(m.role === "assistant" ? { role: "assistant", content: m.text } : { role: "user", content: m.text });
  }
  items.push({ role: "developer", content: renderMomentState(input) });
  if (input.latest.kind === "start") {
    items.push({
      role: "developer",
      content: "La séance commence : salue-le par son prénom en une phrase, puis demande-lui comment il va (le tableau montre la météo de l'humeur).",
    });
  } else if (input.latest.image !== undefined) {
    items.push({
      role: "user",
      content: [
        { type: "input_text", text: input.latest.text },
        { type: "input_image", image_url: input.latest.image },
      ],
    });
  } else {
    items.push({ role: "user", content: input.latest.text });
  }
  return items;
}
