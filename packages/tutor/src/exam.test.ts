import { loadCurriculum, objectivesForGrade } from "@mon-prof/curriculum";
import { describe, expect, it } from "vitest";
import { continueMiniExam, renderMiniExam } from "./exam";
import { applyAnswer, executeTool, initialSessionState, renderExercise, type SessionState, type ToolEnv } from "./index";

const catalog = objectivesForGrade(loadCurriculum(), "4e");
const ADDITION = "ma.arithmetique.operations-sur-des-nombres.A.4.b";
const FACTS = "ma.arithmetique.operations-sur-des-nombres.A.2.c";
const FRENCH_ONLY = "fr.grammaire-phrase.classes-de-mots.1.2.1";

function env(extra: Partial<ToolEnv> = {}) {
  let n = 0;
  let seed = 100;
  const saved: unknown[] = [];
  const e: ToolEnv = {
    catalog,
    today: "2026-12-01",
    now: new Date("2026-12-01T21:10:00Z"),
    child: { prenom: "Samuel", fille: false },
    newSeed: () => ++seed,
    store: {
      saveExercise: async () => `ex-${++n}`,
      saveAlert: async () => {},
      saveObservation: async () => {},
      saveExam: async () => {},
      saveMiniExam: async (m) => {
        saved.push(m);
      },
    },
    ...extra,
  };
  return { env: e, saved };
}

async function start(state: SessionState, args: object, e: ToolEnv) {
  return executeTool("lancer_mini_examen", JSON.stringify(args), state, e);
}

describe("mini-examen", () => {
  it("pose 5 questions sur les notions, à tour de rôle, et prend la place du défi éclair", async () => {
    const { env: e } = env();
    const result = await start(initialSessionState(), { objectifs: [ADDITION, FACTS] }, e);
    expect(result.ok).toBe(true);
    const exam = result.state.miniExam;
    expect(exam?.questions.map((q) => q.objectif)).toEqual([ADDITION, FACTS, ADDITION, FACTS, ADDITION]);
    expect(result.state.exercise?.examen).toBe(true);
    expect(result.event).toMatchObject({ kind: "exercice", examen: { numero: 1, total: 5 } });
    expect(result.state.plan.etape).toBe("defi");
    expect(JSON.stringify(result.output)).not.toContain(result.state.exercise?.reponseTexte ?? "?");
  });

  it("prend par défaut les notions de l'examen qui approche, et le relie à cet examen", async () => {
    const { env: e } = env({ examen: { id: "exam-1", objectifs: [FACTS] } });
    const result = await start(initialSessionState(), {}, e);
    expect(result.state.miniExam).toMatchObject({ objectifs: [FACTS], examId: "exam-1" });
  });

  it("refuse des notions sans exercices générés", async () => {
    const { env: e } = env();
    const result = await start(initialSessionState(), { objectifs: [FRENCH_ONLY] }, e);
    expect(result.ok).toBe(false);
    expect(String(result.output.erreur)).toMatch(/Exercices offerts/);
  });

  it("une chance par question, pas d'indice, la suivante tout de suite ; à la fin, les réussites et l'étoile", async () => {
    const { env: e, saved } = env();
    let state = (await start(initialSessionState(), { objectifs: [FACTS] }, e)).state;
    expect(renderExercise(state, false).join("\n")).toContain("Question de mini-examen : une seule réponse, pas d'indice");
    expect((await executeTool("proposer_exercice", JSON.stringify({ objectif: FACTS }), state, e)).ok).toBe(false);
    expect((await executeTool("montrer_aide_visuelle", "{}", state, e)).ok).toBe(false);
    const answers = ["juste", "faux", "juste", "juste", "faux"];
    for (const [i, kind] of answers.entries()) {
      const current = state.exercise;
      const raw = kind === "juste" ? (current?.reponseTexte ?? "") : "999";
      const applied = applyAnswer(state, raw);
      if (applied === null) throw new Error("réponse illisible");
      state = applied.state;
      expect(state.exercise?.resolu).toBe(true);
      expect(state.miniExam?.derniere).toEqual({ numero: i + 1, juste: kind === "juste" });
      const next = await continueMiniExam(state, e);
      state = next.state;
      if (i < 4) {
        expect(next.events[0]).toMatchObject({ kind: "exercice", examen: { numero: i + 2, total: 5 } });
        expect(renderMiniExam(state).join("\n")).toContain(`Question ${i + 2} sur 5.`);
      }
    }
    expect(saved).toEqual([
      {
        objectifs: [FACTS],
        examId: null,
        results: answers.map((k) => ({ objectif: FACTS, niveau: 1, juste: k === "juste" })),
        successes: 3,
        total: 5,
      },
    ]);
    expect(state.miniExam).toMatchObject({ fini: true, annonce: true });
    expect(state.plan.defi?.bonus).toBe(true);
    // La première question manquée revient au tableau, pour la reprendre avec l'échelle d'indices.
    expect(state.exercise).toMatchObject({ examen: false, resolu: false, tentatives: 1 });
    const text = renderMiniExam(state).join("\n");
    expect(text).toContain("3 réussites.");
    expect(text).toContain("jamais une note ni « sur 5 »");
    expect(text).not.toMatch(/3 sur 5/);
    expect(renderExercise(state, false).join("\n")).toContain("indice 1");
  });
});
