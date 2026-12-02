import { loadCurriculum, objectivesForGrade } from "@mon-prof/curriculum";
import { describe, expect, it } from "vitest";
import { renderSucceededFigures } from "./board";
import {
  applyAnswer,
  buildTurnInput,
  EVAL_CHILDREN,
  executeTool,
  historyNoteOf,
  type HistoryMessage,
  initialSessionState,
  renderBoard,
  type SessionState,
  type ToolEnv,
  type TutorStore,
} from "./index";

/**
 * Le tableau tenu par le code (première séance réelle, 2 décembre 2026) : le prof sait ce qui y
 * est, ne redessine pas la même figure en boucle, et une autre notion n'y laisse pas le vieux visuel.
 */

const catalog = objectivesForGrade(loadCurriculum(), "4e");
const GEO = "ma.geometrie.geometrie.";
const FRACTION = "ma.arithmetique.sens-et-ecriture-des-nombres.B.3";
const RECTANGLE = { type: "quadrilatere", figure: "rectangle", variante: 0 };

function env(): ToolEnv {
  const store: TutorStore = {
    saveExercise: async () => "ex-1",
    saveAlert: async () => {},
    saveObservation: async () => {},
    saveExam: async () => {},
  };
  return {
    catalog,
    today: "2026-12-02",
    now: new Date("2026-12-02T21:00:00Z"),
    store,
    child: { prenom: "Samuel", fille: false },
    newSeed: () => 42,
  };
}

const show = (state: SessionState, visuel: unknown) => executeTool("afficher_visuel", JSON.stringify({ visuel }), state, env());

describe("le tableau tenu par le code", () => {
  it("afficher_visuel garde le visuel au tableau et rend ce que le code voit de la figure", async () => {
    const r = await show(initialSessionState(), RECTANGLE);
    expect(r.ok).toBe(true);
    expect(r.state.tableau?.spec).toMatchObject({ type: "quadrilatere", figure: "rectangle" });
    // Un rectangle a 2 paires de côtés parallèles : le code le dit, le prof n'a pas à deviner.
    expect(r.output.ce_que_le_code_voit).toMatch(/2 paires de côtés parallèles/);
    expect(r.output.ce_que_le_code_voit).toMatch(/4 angles droits/);
    expect(r.output).not.toHaveProperty("note");
    // Le prof répond avant de montrer le visuel : les faits du code lui reviennent au tour suivant, au tableau.
    expect(renderBoard(r.state)).toMatch(/Au tableau en ce moment : Quadrilatère.*2 paires de côtés parallèles.*Ce visuel ne se touche pas/);
  });

  it("le même visuel redessiné : le code le signale au prof", async () => {
    const first = await show(initialSessionState(), RECTANGLE);
    const again = await show(first.state, RECTANGLE);
    expect(again.output.note).toMatch(/déjà au tableau/);
    const other = await show(first.state, { ...RECTANGLE, figure: "losange" });
    expect(other.output).not.toHaveProperty("note");
    expect(other.state.tableau?.spec).toMatchObject({ figure: "losange" });
  });

  it("un dessin libre : le code décrit chaque polygone", async () => {
    const r = await show(initialSessionState(), {
      type: "dessin",
      formes: [{ forme: "polygone", points: [[2, 2], [8, 2], [8, 6], [2, 6]], couleur: "bleu", etiquette: "rectangle" }],
    });
    expect(r.ok).toBe(true);
    expect(r.output.ce_que_le_code_voit).toMatch(/^« rectangle » : Nom le plus précis : rectangle/);
    expect(renderBoard(r.state)).toMatch(/Ce que le code voit \(exact, appuie-toi là-dessus\) : « rectangle »/);
  });

  it("une autre notion vide le tableau d'un vieux visuel et d'un exercice pas réussi", async () => {
    const e = env();
    const exercise = await executeTool("proposer_exercice", JSON.stringify({ objectif: FRACTION }), initialSessionState(), e);
    expect(exercise.state.tableau).toBeNull();
    // Un visuel montré à un tour précédent.
    const shown = await show({ ...exercise.state, childTurns: 3 }, RECTANGLE);
    const later: SessionState = { ...shown.state, childTurns: 4 };
    const r = await executeTool("choisir_notion", JSON.stringify({ matiere: "mathematique", objectifs: [`${GEO}C.7`] }), later, e);
    expect(r.ok).toBe(true);
    expect(r.state.tableau).toBeNull();
    expect(r.state.exercise).toBeNull();
    expect(r.event).toMatchObject({ kind: "notion", nouvelle: true, exerciceRetire: true });
    expect(r.output.tableau).toMatch(/vidé/);
    // Choisir la notion ouvre « Notion du jour » : le code pousse le prof à montrer un visuel.
    expect(renderBoard(r.state)).toBe("- Au tableau en ce moment : aucun visuel. Explique avec un visuel (afficher_visuel).");
  });

  it("le visuel montré pendant ce tour reste : c'est celui de la nouvelle notion", async () => {
    const state: SessionState = { ...initialSessionState(), childTurns: 5, focus: { matiere: "mathematique", objectifs: [FRACTION] } };
    const shown = await show(state, RECTANGLE);
    const r = await executeTool("choisir_notion", JSON.stringify({ matiere: "mathematique", objectifs: [`${GEO}C.5`] }), shown.state, env());
    expect(r.state.tableau?.spec).toMatchObject({ figure: "rectangle" });
    expect(r.output).not.toHaveProperty("tableau");
    expect(r.event).toMatchObject({ kind: "notion", nouvelle: true });
  });

  it("la même notion ne vide rien", async () => {
    const state: SessionState = { ...initialSessionState(), childTurns: 1, focus: { matiere: "mathematique", objectifs: [`${GEO}C.5`] } };
    const shown = await show(state, RECTANGLE);
    const r = await executeTool("choisir_notion", JSON.stringify({ matiere: "mathematique", objectifs: [`${GEO}C.5`] }), { ...shown.state, childTurns: 2 }, env());
    expect(r.state.tableau).not.toBeNull();
    expect(r.event).not.toHaveProperty("nouvelle");
  });

  it("proposer_exercice garde la figure dont le prof parle et rend la figure touchable", async () => {
    const r = await executeTool("proposer_exercice", JSON.stringify({ objectif: `${GEO}C.5`, niveau: 1, figure: "losange" }), initialSessionState(), env());
    expect(r.ok).toBe(true);
    expect(r.event).toMatchObject({ kind: "exercice", saisie: "manipuler", manipulation: { kind: "toucher_figure", visuel: { figure: "losange" } } });
    const named = await executeTool("proposer_exercice", JSON.stringify({ objectif: `${GEO}C.7`, niveau: 1 }), initialSessionState(), env());
    expect(named.event).toMatchObject({ kind: "exercice", saisie: "choix", illustration: { type: "quadrilatere" } });
  });

  it("une pause bouge vide le visuel", async () => {
    const shown = await show(initialSessionState(), RECTANGLE);
    const r = await executeTool("pause_bouge", JSON.stringify({ activite: "sauts" }), shown.state, env());
    expect(r.state.tableau).toBeNull();
  });
});

describe("l'historique montre au prof ce qui a été mis au tableau", () => {
  it("les visuels, exercices et vérifications deviennent des notes, jamais la réponse", () => {
    expect(historyNoteOf({ kind: "visuel", description: "Quadrilatère, une figure à 4 côtés." })).toBe("visuel montré : Quadrilatère, une figure à 4 côtés.");
    expect(historyNoteOf({ kind: "exercice", enonce: "Trouve 2 côtés parallèles." })).toBe("exercice posé : « Trouve 2 côtés parallèles. »");
    expect(historyNoteOf({ kind: "verification", juste: true, remarque: null })).toMatch(/JUSTE/);
    expect(historyNoteOf({ kind: "detour", total: 1 })).toBeNull();
    expect(historyNoteOf(null)).toBeNull();
  });

  it("les notes vont au modèle comme messages du code, sans compter dans la limite des messages", () => {
    const history: HistoryMessage[] = [];
    for (let i = 0; i < 40; i += 1) {
      history.push({ role: i % 2 === 0 ? "user" : "assistant", text: `message ${i}` });
      if (i % 2 === 1) history.push({ role: "note", text: `visuel montré : figure ${i}` });
    }
    const input = buildTurnInput({
      child: EVAL_CHILDREN.fille,
      today: "2026-12-02",
      now: new Date("2026-12-02T21:00:00Z"),
      sessionStartedAt: new Date("2026-12-02T20:50:00Z"),
      state: initialSessionState(),
      exams: [],
      focus: [],
      catalog,
      justAnswered: false,
      progressFacts: [],
      memories: [],
      history,
      latest: { kind: "message", text: "Encore un !" },
    });
    const notes = input.filter((m) => "role" in m && m.role === "developer" && typeof m.content === "string" && m.content.startsWith("(Tableau : "));
    expect(notes.length).toBeGreaterThan(10);
    const spoken = input.filter((m) => "role" in m && (m.role === "assistant" || (m.role === "user" && m.content !== "Encore un !")));
    expect(spoken).toHaveLength(30);
    expect(input.some((m) => "content" in m && m.content === "(10 messages plus anciens de la séance ne sont pas montrés.)")).toBe(true);
  });
});

describe("jamais la même question deux fois de suite", () => {
  it("un nouvel exercice ne repose pas la même question avec la même réponse", async () => {
    let seed = 0;
    const e: ToolEnv = { ...env(), newSeed: () => (seed += 1) };
    let state = initialSessionState();
    let previous: { enonce: string; reponseTexte?: string } | null = null;
    for (let i = 0; i < 12; i += 1) {
      const r = await executeTool("proposer_exercice", JSON.stringify({ objectif: `${GEO}C.7`, niveau: 1 }), state, e);
      const ex = r.state.exercise;
      if (ex === null) throw new Error("exercice absent");
      if (previous !== null) expect(`${ex.enonce} ${ex.reponseTexte}`).not.toBe(`${previous.enonce} ${previous.reponseTexte}`);
      previous = ex;
      state = r.state;
    }
  });
});

describe("c'est le prof qui choisit la figure suivante", () => {
  const answer = (r: { state: SessionState }) => {
    const ex = r.state.exercise;
    if (ex?.reponse?.kind !== "choix") throw new Error("exercice à choix attendu");
    return ex.reponse.options[ex.reponse.correct] ?? "";
  };

  it("une figure réussie est notée, et le prof la voit dans l'état du moment", async () => {
    const r = await executeTool("proposer_exercice", JSON.stringify({ objectif: `${GEO}C.7`, niveau: 1, figure: "rectangle" }), initialSessionState(), env());
    // Pas encore réussie : le nom est la réponse, le prof ne le connaît pas.
    expect(r.output).not.toHaveProperty("figure");
    const applied = applyAnswer(r.state, answer(r));
    expect(applied?.result.statut).toBe("juste");
    const state = applied?.state ?? r.state;
    expect(state.figuresReussies).toEqual([{ objectif: `${GEO}C.7`, figure: "rectangle" }]);
    expect(renderSucceededFigures(state)).toMatch(/figures réussies cette séance : rectangle \(nommer\).*C'est toi qui choisis la suite/);
  });

  it("sans figure choisie, le code n'en tire pas une déjà réussie", async () => {
    let seed = 0;
    const e: ToolEnv = { ...env(), newSeed: () => (seed += 1) };
    const state: SessionState = {
      ...initialSessionState(),
      figuresReussies: [
        { objectif: `${GEO}C.7`, figure: "rectangle" },
        { objectif: `${GEO}C.7`, figure: "carre" },
      ],
    };
    for (let i = 0; i < 10; i += 1) {
      const r = await executeTool("proposer_exercice", JSON.stringify({ objectif: `${GEO}C.7`, niveau: 1 }), state, e);
      expect(answer(r)).toBe("Losange");
    }
    // Le prof garde la main : une figure demandée est respectée.
    const asked = await executeTool("proposer_exercice", JSON.stringify({ objectif: `${GEO}C.7`, niveau: 1, figure: "rectangle" }), state, e);
    expect(answer(asked)).toBe("Rectangle");
  });

  it("pour toucher des côtés, le prof apprend la figure pour en parler juste", async () => {
    const r = await executeTool("proposer_exercice", JSON.stringify({ objectif: `${GEO}C.5`, niveau: 1, figure: "trapeze" }), initialSessionState(), env());
    expect(r.output.figure).toBe("trapèze");
  });
});
