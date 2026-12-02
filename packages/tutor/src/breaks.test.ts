import { loadCurriculum, objectivesForGrade } from "@mon-prof/curriculum";
import { describe, expect, it } from "vitest";
import {
  applyChoiceClick,
  asksForBreak,
  type BreakSettings,
  breakStatus,
  buildTurnInput,
  EVAL_CHILDREN,
  executeTool,
  initialSessionState,
  moveToStep,
  renderChildSheet,
  type SessionState,
  type ToolEnv,
  type TurnContextInput,
} from "./index";

const catalog = objectivesForGrade(loadCurriculum(), "4e");
const START = new Date("2026-12-01T21:00:00Z");
const at = (minutes: number) => new Date(START.getTime() + minutes * 60_000);
const ON: BreakSettings = { enabled: true, everyMinutes: 8 };

/** Séance où l'accueil (l'ouverture) a duré `opening` minutes, puis le réchauffement a commencé. */
function working(opening: number): SessionState {
  const base = initialSessionState();
  const moved = moveToStep(base.plan, "rechauffement", at(opening));
  if (!moved.ok) throw new Error("plan");
  return { ...base, humeur: "soleil", plan: moved.plan };
}

function env(now: Date, settings: BreakSettings = ON, demande = false): ToolEnv {
  return {
    catalog,
    today: "2026-12-01",
    now,
    store: {
      saveExercise: async () => "ex-1",
      saveAlert: async () => undefined,
      saveObservation: async () => undefined,
      saveExam: async () => undefined,
    },
    child: { prenom: "Samuel", fille: false },
    newSeed: () => 42,
    pauses: { settings, sessionStartedAt: START, demande },
  };
}

describe("pause bouge : le code dit quand", () => {
  it("compte les minutes de travail : les questions de l'accueil ne comptent pas", () => {
    expect(breakStatus(initialSessionState(), ON, at(5), START)).toEqual({ kind: "ouverture" });
    // 3 minutes d'ouverture, puis 2 minutes de travail : pas encore (6 minutes à attendre).
    expect(breakStatus(working(3), ON, at(5), START)).toEqual({ kind: "pas_encore", travail: 2, dans: 6 });
    expect(breakStatus(working(3), ON, at(11), START)).toEqual({ kind: "due", travail: 8 });
    expect(breakStatus(working(3), { enabled: false, everyMinutes: 8 }, at(30), START)).toEqual({ kind: "desactivees" });
  });

  it("repart à zéro après chaque pause", () => {
    const state = { ...working(2), moveBreaks: { count: 1, lastAt: at(10).toISOString() } };
    expect(breakStatus(state, ON, at(14), START)).toEqual({ kind: "pas_encore", travail: 4, dans: 4 });
  });

  it("refuse une pause bouge après le premier exercice ; la lance quand elle est due", async () => {
    const early = await executeTool("pause_bouge", '{"activite":"sauts"}', working(1), env(at(3)));
    expect(early.ok).toBe(false);
    expect(early.event).toMatchObject({ kind: "refus", erreur: expect.stringContaining("dans environ 6 min de travail") });
    expect(early.state.moveBreaks.count).toBe(0);
    const step = await executeTool("changer_etape", '{"etape":"pause"}', working(1), env(at(3)));
    expect(step.ok).toBe(false);

    const due = await executeTool("pause_bouge", '{"activite":"sauts"}', working(1), env(at(9)));
    expect(due.ok).toBe(true);
    expect(due.state.moveBreaks).toEqual({ count: 1, lastAt: at(9).toISOString() });
    expect(due.state.plan.etape).toBe("pause");
  });

  it("plus tôt s'il la demande ou s'il décroche", async () => {
    expect(asksForBreak("Je peux faire une pause ?")).toBe(true);
    expect(asksForBreak("🤸 Une pause")).toBe(true);
    expect(asksForBreak("Plus facile")).toBe(false);
    expect((await executeTool("pause_bouge", '{"activite":"sauts"}', working(1), env(at(3), ON, true))).ok).toBe(true);
    const lost = { ...working(1), signaux: { jeSaisPas: 2, rapides: 0 } };
    expect((await executeTool("pause_bouge", '{"activite":"respiration"}', lost, env(at(3)))).ok).toBe(true);
  });

  it("désactivées par le parent : jamais, même s'il décroche", async () => {
    const off = { enabled: false, everyMinutes: 8 };
    const lost = { ...working(1), signaux: { jeSaisPas: 3, rapides: 3 } };
    const refused = await executeTool("pause_bouge", '{"activite":"sauts"}', lost, env(at(20), off, true));
    expect(refused.ok).toBe(false);
    expect(refused.event).toMatchObject({ erreur: expect.stringContaining("désactivé les pauses bouge") });
  });

  it("après la notion du jour, la pause pas encore due ne bloque pas : son étoile vient plus tard", async () => {
    let state = working(1);
    for (const etape of ["notion", "pratique"] as const) {
      const moved = moveToStep(state.plan, etape, at(4));
      if (!moved.ok) throw new Error("plan");
      state = { ...state, plan: moved.plan };
    }
    expect(state.plan.faites).toEqual(["accueil", "rechauffement", "notion"]);
    const pause = await executeTool("pause_bouge", '{"activite":"etirements"}', state, env(at(10)));
    expect(pause.state.plan.etape).toBe("pratique");
    expect(pause.state.plan.faites).toContain("pause");
  });
});

describe("pause bouge : le bouton « C'est fait ! »", () => {
  it("le tableau montre la pause et un bouton ; le toucher dit au prof qu'elle est finie", async () => {
    const pause = await executeTool("pause_bouge", '{"activite":"etirements"}', working(1), env(at(9)));
    expect(pause.event).toMatchObject({
      kind: "pause_bouge",
      activite: "etirements",
      choix: { question: "Pause bouge : on s'étire ! 🤸", options: [{ libelle: "C'est fait !", icone: "✅" }] },
    });
    const choice = pause.state.choix;
    if (choice === null) throw new Error("bouton absent");
    expect(choice.source).toBe("pause");
    const clicked = await applyChoiceClick(pause.state, choice.id, choice.options[0]?.id ?? "", {
      today: "2026-12-01",
      store: env(at(10)).store,
      themes: [],
      offered: new Set(),
      notes: [],
    });
    expect(clicked?.bouton).toContain("sa pause bouge est finie");
    expect(clicked?.state.choix).toBeNull();
  });
});

describe("pause bouge dans le contexte du prof", () => {
  const input = (state: SessionState, now: Date, moveBreaks = true): TurnContextInput => ({
    child: { ...EVAL_CHILDREN.garcon, moveBreaks },
    today: "2026-12-01",
    now,
    sessionStartedAt: START,
    state,
    exams: [],
    focus: [],
    catalog,
    justAnswered: false,
    progressFacts: [],
    memories: [],
    history: [],
    latest: { kind: "message", text: "Ok" },
  });
  const moment = (i: TurnContextInput) => {
    const item = buildTurnInput(i).at(-2);
    return item && "content" in item && typeof item.content === "string" ? item.content : "";
  };

  it("dit « pas encore » puis « c'est le temps » ; saute la pause du plan si elle n'est pas due", () => {
    const notion = (() => {
      const moved = moveToStep(working(1).plan, "notion", at(2));
      if (!moved.ok) throw new Error("plan");
      return { ...working(1), plan: moved.plan };
    })();
    const early = moment(input(notion, at(8.5)));
    expect(early).toContain("Pause bouge : pas encore, dans environ 1 min de travail");
    expect(early).toContain("Il est temps de passer à « Pratique »");
    const due = moment(input(notion, at(9.5)));
    expect(due).toContain("Pause bouge : c'est le temps, 8 min de travail sans pause. Lance pause_bouge maintenant");
    expect(due).toContain("Il est temps de passer à « Pause bouge »");
  });

  it("désactivées : 6 étapes, et le prof le sait", () => {
    const off = moment(input(working(1), at(12), false));
    expect(off).toContain("Étape du plan : 2 sur 6");
    expect(off).toContain("Pause bouge : désactivées par le parent");
    expect(renderChildSheet({ ...EVAL_CHILDREN.garcon, moveBreaks: false })).toContain("Pauses bouge : désactivées par le parent");
    const session = buildTurnInput(input(working(1), at(12), false))[1];
    expect(session && "content" in session ? session.content : "").toContain("Chaque séance suit les mêmes 6 étapes");
  });
});
