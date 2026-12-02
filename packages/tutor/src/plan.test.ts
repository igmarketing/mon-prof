import { loadCurriculum, objectivesForGrade } from "@mon-prof/curriculum";
import { describe, expect, it } from "vitest";
import {
  applyAnswer,
  buildTurnInput,
  EVAL_CHILDREN,
  executeTool,
  initialSessionState,
  noteChildMessage,
  parseSessionState,
  type SessionState,
  type ToolEnv,
} from "./index";
import { moveToStep, practiceWeek, starsOf, stepMinutes, warmupObjectives } from "./plan";

const catalog = objectivesForGrade(loadCurriculum(), "4e");
const ADDITION = "ma.arithmetique.operations-sur-des-nombres.A.4.b";
const FACTS = "ma.arithmetique.operations-sur-des-nombres.A.2.c";
const NOW = new Date("2026-12-01T21:05:00Z");

function env(extra: Partial<ToolEnv> = {}): ToolEnv {
  let n = 0;
  return {
    catalog,
    today: "2026-12-01",
    now: NOW,
    child: { prenom: "Samuel", fille: false },
    newSeed: () => 7,
    store: {
      saveExercise: async () => `ex-${++n}`,
      saveAlert: async () => {},
      saveObservation: async () => {},
      saveExam: async () => {},
    },
    ...extra,
  };
}

const run = (name: string, args: object, state: SessionState, e = env()) => executeTool(name, JSON.stringify(args), state, e);

function moment(state: SessionState): string {
  const item = buildTurnInput({
    child: EVAL_CHILDREN.garcon,
    today: "2026-12-01",
    now: NOW,
    sessionStartedAt: new Date("2026-12-01T21:00:00Z"),
    state,
    exams: [],
    focus: [],
    catalog,
    justAnswered: false,
    progressFacts: [],
    memories: [],
    history: [],
    latest: { kind: "message", text: "allo" },
  }).at(-2);
  return item && "content" in item && typeof item.content === "string" ? item.content : "";
}

describe("plan de séance", () => {
  it("avance d'étape en étape, une étoile par étape faite, jamais en arrière", async () => {
    let state = initialSessionState();
    expect(state.plan.etape).toBe("accueil");
    const warm = await run("changer_etape", { etape: "rechauffement" }, state);
    state = warm.state;
    expect(warm.event).toEqual({ kind: "etape", etape: "rechauffement", etoiles: 1 });
    // Sauter la notion du jour : pas d'étoile pour elle.
    state = (await run("changer_etape", { etape: "pause" }, state)).state;
    expect(state.plan.faites).toEqual(["accueil", "rechauffement"]);
    const back = await run("changer_etape", { etape: "notion" }, state);
    expect(back.ok).toBe(false);
    expect(starsOf(state.plan)).toBe(2);
  });

  it("suit tout seul : exercice à l'accueil, pause bouge, exercice après la pause, fin de séance", async () => {
    let state = initialSessionState();
    state = (await run("proposer_exercice", { objectif: FACTS }, state, env({ rechauffement: [FACTS] }))).state;
    expect(state.plan.etape).toBe("rechauffement");
    state = (await run("proposer_exercice", { objectif: ADDITION }, initialSessionState())).state;
    expect(state.plan.etape).toBe("rechauffement");
    state = (await run("choisir_notion", { matiere: "mathematique", objectifs: [ADDITION] }, state)).state;
    expect(state.plan.etape).toBe("notion");
    state = (await run("pause_bouge", { activite: "etirements" }, state)).state;
    expect(state.plan.etape).toBe("pause");
    state = (await run("proposer_exercice", { objectif: ADDITION }, state)).state;
    expect(state.plan.etape).toBe("pratique");
    state = (await run("terminer_seance", { raison: "fin_prevue" }, state)).state;
    expect(state.plan.faites).toEqual(["accueil", "rechauffement", "notion", "pause", "pratique", "bilan"]);
    expect(state.ended).toBe(true);
  });

  it("défi éclair : un cran plus difficile, étoile bonus à la 3e réussite", async () => {
    let state = (await run("proposer_exercice", { objectif: ADDITION, niveau: 1 }, initialSessionState())).state;
    const defi = await run("changer_etape", { etape: "defi" }, state);
    state = defi.state;
    expect(state.plan.defi).toMatchObject({ objectif: ADDITION, niveau: 2, reussites: 0, bonus: false });
    for (let i = 1; i <= 3; i++) {
      state = (await run("proposer_exercice", { objectif: ADDITION }, state)).state;
      expect(state.exercise?.niveau).toBe(2);
      state = applyAnswer(state, state.exercise?.reponseTexte ?? "")?.state ?? state;
      expect(state.plan.defi?.reussites).toBe(i);
    }
    expect(state.plan.defi?.bonus).toBe(true);
    expect(starsOf(state.plan)).toBe(state.plan.faites.length + 1);
    expect(moment(state)).toContain("défi réussi : étoile bonus gagnée");
  });

  it("dit au prof l'étape, le temps et quand passer à la suivante", () => {
    const state = initialSessionState();
    const text = moment(state);
    expect(text).toContain("Étape du plan : 1 sur 7, Accueil, depuis 5 min (visée : 3 min).");
    // Pendant l'ouverture guidée, le prof ne coupe pas court pour passer au réchauffement.
    expect(text).not.toContain("Il est temps de passer");
    const opened = { ...state, ouverture: { ...state.ouverture, finie: true } };
    expect(moment(opened)).toContain("Il est temps de passer à « Réchauffement » (changer_etape)");
    expect(text).toContain("Météo de l'humeur : pas encore choisie (le tableau la lui demande).");
    expect(moment({ ...state, humeur: "pluie" })).toContain("Météo de l'humeur : 🌧️ Pas fort ; journée difficile");
  });

  it("allonge les étapes souples pour une séance plus longue", () => {
    expect(stepMinutes("notion", 20)).toBe(6);
    expect(stepMinutes("notion", 30)).toBe(9);
    expect(stepMinutes("pause", 30)).toBe(1);
  });

  it("garde un ancien état de séance lisible (plan par défaut)", () => {
    const { plan: _p, humeur: _h, signaux: _s, ...old } = initialSessionState();
    expect(parseSessionState(old).plan.etape).toBe("accueil");
    expect(moveToStep(parseSessionState(old).plan, "notion", NOW).ok).toBe(true);
  });
});

describe("signaux de décrochage", () => {
  it("compte les « je sais pas » et les réponses fausses éclair, et les efface à une réussite", async () => {
    let state = (await run("proposer_exercice", { objectif: ADDITION, niveau: 1 }, initialSessionState())).state;
    state = noteChildMessage(state, "Je sais pas");
    state = noteChildMessage(state, "chais pas...");
    expect(state.signaux.jeSaisPas).toBe(2);
    expect(moment(state)).toContain("« je sais pas » répétés");
    const shownAt = new Date(state.exercise?.montreA ?? NOW.toISOString());
    state = applyAnswer(state, "1", null, new Date(shownAt.getTime() + 1500))?.state ?? state;
    state = applyAnswer(state, "2", null, new Date(shownAt.getTime() + 2500))?.state ?? state;
    expect(state.signaux.rapides).toBe(2);
    expect(moment(state)).toContain("réponses au hasard, très rapides");
    state = applyAnswer(state, state.exercise?.reponseTexte ?? "", null, new Date(shownAt.getTime() + 60_000))?.state ?? state;
    expect(state.signaux).toEqual({ jeSaisPas: 0, rapides: 0 });
  });
});

describe("réchauffement et semaine", () => {
  it("prend des objectifs réussis du premier coup un autre jour, les plus récents d'abord", () => {
    const attempts = [
      { day: "2026-11-27", objectif: "a", correct: true, firstTry: true },
      { day: "2026-11-28", objectif: "b", correct: false, firstTry: true },
      { day: "2026-11-29", objectif: "c", correct: true, firstTry: true },
      { day: "2026-12-01", objectif: "d", correct: true, firstTry: true },
    ];
    expect(warmupObjectives(attempts, "2026-12-01", new Set(["a", "b", "c", "d"]))).toEqual(["c", "a"]);
    expect(warmupObjectives(attempts, "2026-12-01", new Set(["a"]))).toEqual(["a"]);
  });

  it("montre la semaine du lundi au dimanche, sans jamais rien enlever", () => {
    const week = practiceWeek("2026-12-03", new Set(["2026-11-30", "2026-12-02"]));
    expect(week.map((d) => d.jour).join("")).toBe("LMMJVSD");
    expect(week[0]).toMatchObject({ date: "2026-11-30", pratique: true });
    expect(week[2]).toMatchObject({ date: "2026-12-02", pratique: true });
    expect(week[3]).toMatchObject({ date: "2026-12-03", pratique: false, aujourdhui: true });
  });
});
