import { addDays, daysBetween } from "./calendar";
import type { AttemptRecord } from "./progress";

/**
 * Plan de séance (phase 4, étape 5 ; docs/tdah-pedagogie.md, « Structure d'une séance »).
 * Chaque séance suit les mêmes 7 étapes : l'enfant sait toujours où il en est. Le code tient
 * l'étape en cours, son début, les étapes faites (une étoile chacune : l'effort, pas la réussite)
 * et le défi éclair ; le prof avance avec `changer_etape`. Ce qu'on pratique, le prof le propose
 * (ouverture guidée, opening.ts) et l'enfant choisit parmi ses propositions.
 */

export const PLAN_STEPS = ["accueil", "rechauffement", "notion", "pause", "pratique", "defi", "bilan"] as const;
export type PlanStep = (typeof PLAN_STEPS)[number];

export interface PlanStepInfo {
  titre: string;
  /** Pictogramme de la barre des étapes. */
  icone: string;
  /** Durée pour une séance de 20 minutes ; les étapes « souples » s'allongent avec la séance. */
  minutes: number;
  souple: boolean;
  /** Ce que le prof fait à cette étape. */
  aFaire: string;
}

export const PLAN_INFO: Record<PlanStep, PlanStepInfo> = {
  accueil: {
    titre: "Accueil",
    icone: "👋",
    minutes: 3,
    souple: false,
    aFaire:
      "le code dit bonjour et le tableau demande la météo ; réagis-y en une phrase, puis suis l'ouverture guidée (examens, ce qu'il fait en classe, ce qui est difficile, choix du jour), une question à la fois, avec les boutons du tableau",
  },
  rechauffement: {
    titre: "Réchauffement",
    icone: "🔥",
    minutes: 2.5,
    souple: true,
    aFaire: "2 ou 3 questions faciles, déjà réussies avant (liste « Réchauffement ») : un succès rapide pour démarrer",
  },
  notion: {
    titre: "Notion du jour",
    icone: "💡",
    minutes: 6,
    souple: true,
    aFaire: "je fais, on fait, tu fais, avec un visuel au tableau, sur le choix du jour",
  },
  pause: {
    titre: "Pause bouge",
    icone: "🤸",
    minutes: 1,
    souple: false,
    aFaire:
      "seulement quand l'état du moment dit que la pause est due : lance pause_bouge et guide le mouvement ; le tableau lui donne le bouton « C'est fait ! »",
  },
  pratique: {
    titre: "Pratique",
    icone: "✏️",
    minutes: 6,
    souple: true,
    aFaire: "exercices courts avec proposer_exercice, au niveau conseillé, sur le choix du jour",
  },
  defi: {
    titre: "Défi éclair",
    icone: "🏆",
    minutes: 2.5,
    souple: true,
    aFaire:
      "annonce un défi : 3 réussites, un cran plus difficile (le code donne le niveau) ; une étoile bonus s'il va au bout. Si un examen approche, ou s'il le demande, un mini-examen à la place (lancer_mini_examen)",
  },
  bilan: {
    titre: "Bilan",
    icone: "⭐",
    minutes: 1,
    souple: false,
    aFaire: "il dit ce qu'il a appris ; nomme un progrès réel et ses étoiles ; donne un avant-goût, puis appelle terminer_seance",
  },
};

/** Réussites qu'il faut au défi éclair pour l'étoile bonus. */
export const DEFI_REUSSITES = 3;

export const HUMEURS = ["soleil", "nuage", "pluie"] as const;
export type Humeur = (typeof HUMEURS)[number];

export const HUMEUR_INFO: Record<Humeur, { icone: string; libelle: string; consigne: string }> = {
  soleil: { icone: "☀️", libelle: "Super", consigne: "il est en forme : garde ton énergie, une bonne séance t'attend" },
  nuage: { icone: "⛅", libelle: "Correct", consigne: "humeur moyenne : commence doucement, avec une réussite rapide" },
  pluie: {
    icone: "🌧️",
    libelle: "Pas fort",
    consigne:
      "journée difficile : nomme ce qu'il ressent sans insister, offre deux choix faciles, des tâches plus courtes et une pause bouge plus tôt ; s'il parle d'un sujet sensible, signaler_au_parent",
  },
};

/**
 * Étapes de la séance de cet enfant : sans « Pause bouge » si le parent a désactivé les pauses.
 * La pause bouge vient quand le code la dit due (breaks.ts), pas à heure fixe dans le plan.
 */
export function planSteps(moveBreaks: boolean): readonly PlanStep[] {
  return moveBreaks ? PLAN_STEPS : PLAN_STEPS.filter((s) => s !== "pause");
}

/** Durée visée d'une étape pour une séance de `sessionMinutes` minutes (au demi-minute près). */
export function stepMinutes(step: PlanStep, sessionMinutes: number): number {
  const info = PLAN_INFO[step];
  if (!info.souple) return info.minutes;
  return Math.max(1, Math.round(info.minutes * (sessionMinutes / 20) * 2) / 2);
}

export interface PlanState {
  etape: PlanStep;
  /** Début de l'étape en cours (ISO 8601) ; null = début de la séance. */
  depuis: string | null;
  /** Étapes faites, dans l'ordre (une étoile chacune). */
  faites: PlanStep[];
  /** Défi éclair en cours ou fait. */
  defi: { objectif: string; niveau: 1 | 2 | 3; reussites: number; bonus: boolean } | null;
  /**
   * Début du travail (ISO 8601) : la fin de l'accueil. Le temps avant la première pause bouge
   * se compte de là : les questions de l'ouverture ne comptent pas. Absent dans les anciennes séances.
   */
  travail?: string | null;
}

export function initialPlan(): PlanState {
  return { etape: "accueil", depuis: null, faites: [], defi: null };
}

/** Étoiles de la séance : une par étape faite, plus le bonus du défi. */
export function starsOf(plan: PlanState): number {
  return plan.faites.length + (plan.defi?.bonus ? 1 : 0);
}

const indexOf = (step: PlanStep) => PLAN_STEPS.indexOf(step);

/**
 * Passe à une étape plus loin dans le plan. L'étape quittée est faite (une étoile) ; les étapes
 * sautées ne le sont pas. On ne revient jamais en arrière (le plan est une routine, pas un menu).
 */
export function moveToStep(
  plan: PlanState,
  target: PlanStep,
  now: Date,
  defi: { objectif: string; niveau: 1 | 2 | 3 } | null = null,
): { ok: true; plan: PlanState } | { ok: false; erreur: string } {
  if (target === plan.etape) return { ok: true, plan };
  if (indexOf(target) < indexOf(plan.etape)) {
    return { ok: false, erreur: `On ne revient pas à « ${PLAN_INFO[target].titre} » : l'étape en cours est « ${PLAN_INFO[plan.etape].titre} ».` };
  }
  const faites = plan.faites.includes(plan.etape) ? plan.faites : [...plan.faites, plan.etape];
  return {
    ok: true,
    plan: {
      etape: target,
      depuis: now.toISOString(),
      faites,
      defi: target === "defi" && defi !== null ? { ...defi, reussites: 0, bonus: false } : plan.defi,
      travail: plan.etape === "accueil" ? now.toISOString() : (plan.travail ?? null),
    },
  };
}

/**
 * Une pause bouge faite : avant la pratique, le plan passe à l'étape « Pause bouge » ; plus tard
 * (elle vient quand elle est due), l'étape compte quand même comme faite (son étoile).
 */
export function planAfterMoveBreak(plan: PlanState, now: Date): PlanState {
  if (plan.faites.includes("pause") || plan.etape === "pause") return plan;
  if (indexOf(plan.etape) < indexOf("pause")) {
    const moved = moveToStep(plan, "pause", now);
    return moved.ok ? moved.plan : plan;
  }
  return { ...plan, faites: [...plan.faites, "pause"] };
}

/** Fin de séance : le bilan est fait (une étoile). */
export function finishPlan(plan: PlanState, now: Date): PlanState {
  const moved = moveToStep(plan, "bilan", now);
  const next = moved.ok ? moved.plan : plan;
  return next.faites.includes("bilan") ? next : { ...next, faites: [...next.faites, "bilan"] };
}

/** Une réussite au défi éclair (bonus à la 3e). */
export function recordDefiSuccess(plan: PlanState, objectif: string): PlanState {
  if (plan.etape !== "defi" || plan.defi === null || plan.defi.objectif !== objectif) return plan;
  const reussites = plan.defi.reussites + 1;
  return { ...plan, defi: { ...plan.defi, reussites, bonus: plan.defi.bonus || reussites >= DEFI_REUSSITES } };
}

/** Objectifs pour le réchauffement : réussis du premier coup un autre jour, les plus récents d'abord. */
export function warmupObjectives(attempts: readonly AttemptRecord[], today: string, offered: ReadonlySet<string>, max = 3): string[] {
  const out: string[] = [];
  for (const a of [...attempts].reverse()) {
    if (a.day === today || !a.correct || !a.firstTry || !offered.has(a.objectif) || out.includes(a.objectif)) continue;
    out.push(a.objectif);
    if (out.length >= max) break;
  }
  return out;
}

/** Les 7 jours de la semaine en cours (lundi à dimanche), avec les jours où l'enfant a gagné une étoile. */
export function practiceWeek(today: string, starDays: ReadonlySet<string>): { jour: string; date: string; pratique: boolean; aujourdhui: boolean }[] {
  const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = lundi
  const monday = addDays(today, -weekday);
  return ["L", "M", "M", "J", "V", "S", "D"].map((jour, i) => {
    const date = addDays(monday, i);
    return { jour, date, pratique: starDays.has(date), aujourdhui: daysBetween(today, date) === 0 };
  });
}
