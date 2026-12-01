import { loadCurriculum, objectivesForGrade } from "@mon-prof/curriculum";
import { describe, expect, it } from "vitest";
import {
  executeTool,
  initialSessionState,
  type ModelEvent,
  type ModelRequest,
  runTutorTurn,
  type SessionState,
  type ToolEnv,
  toolDefinitions,
  TOOL_NAMES,
  type TurnOutput,
  type TutorStore,
} from "./index";

const catalog = objectivesForGrade(loadCurriculum(), "4e");
const FRACTION = "ma.arithmetique.sens-et-ecriture-des-nombres.B.3";

function memoryStore() {
  const saved = {
    alerts: [] as { motif: string; resume: string }[],
    observations: [] as string[],
    exams: [] as Parameters<TutorStore["saveExam"]>[0][],
    exercises: [] as Parameters<TutorStore["saveExercise"]>[0][],
  };
  const store: TutorStore = {
    saveExercise: async (e) => {
      saved.exercises.push(e);
      return `ex-${saved.exercises.length}`;
    },
    saveAlert: async (a) => void saved.alerts.push(a),
    saveObservation: async (o) => void saved.observations.push(o),
    saveExam: async (e) => void saved.exams.push(e),
  };
  return { saved, store };
}

function env(store: TutorStore): ToolEnv {
  return {
    catalog,
    today: "2026-12-01",
    now: new Date("2026-12-01T21:00:00Z"),
    store,
    child: { prenom: "Samuel", fille: false },
    newSeed: () => 42,
  };
}

describe("définitions des outils", () => {
  it("offrent chaque outil au format de l'API Responses, sans $schema", () => {
    const tools = toolDefinitions();
    expect(tools.map((t) => t.name)).toEqual(TOOL_NAMES);
    for (const t of tools) {
      expect(t.type).toBe("function");
      expect(t.parameters.type).toBe("object");
      expect(t.parameters).not.toHaveProperty("$schema");
      expect(t.description.length).toBeGreaterThan(10);
    }
    const exam = tools.find((t) => t.name === "enregistrer_examen");
    expect(exam?.parameters.required).toEqual(["date", "matiere", "description"]);
  });
});

describe("exécution des outils", () => {
  it("refuse un outil inconnu, un JSON illisible et des arguments invalides", async () => {
    const { store } = memoryStore();
    const state = initialSessionState();
    expect((await executeTool("lancer_fusee", "{}", state, env(store))).output.erreur).toMatch(/Outil inconnu/);
    expect((await executeTool("noter_detour", "{oups", state, env(store))).output.erreur).toMatch(/illisibles/);
    const bad = await executeTool("noter_detour", '{"categorie":"jeux_video"}', state, env(store));
    expect(bad.ok).toBe(false);
    expect(bad.needsFollowUp).toBe(true);
    expect(bad.output.erreur).toMatch(/Arguments invalides : categorie/);
    expect(bad.state).toBe(state);
  });

  it("cherche des objectifs dans le programme validé de l'année", async () => {
    const { store } = memoryStore();
    const r = await executeTool(
      "chercher_objectifs",
      '{"matiere":"mathematique","mots_cles":"fractions"}',
      initialSessionState(),
      env(store),
    );
    expect(r.ok).toBe(true);
    expect(r.needsFollowUp).toBe(true);
    const ids = (r.output.resultats as { id: string }[]).map((x) => x.id);
    expect(ids).toContain(FRACTION);
  });

  it("choisit une notion seulement parmi les objectifs validés", async () => {
    const { store } = memoryStore();
    const refused = await executeTool(
      "choisir_notion",
      '{"matiere":"mathematique","objectifs":["ma.inventee.1"]}',
      initialSessionState(),
      env(store),
    );
    expect(refused.ok).toBe(false);
    expect(refused.state.focus).toBeNull();
    const ok = await executeTool(
      "choisir_notion",
      JSON.stringify({ matiere: "mathematique", objectifs: [FRACTION] }),
      initialSessionState(),
      env(store),
    );
    expect(ok.ok).toBe(true);
    expect(ok.state.focus).toEqual({ matiere: "mathematique", objectifs: [FRACTION] });
    expect(String((ok.output.notion as string[])[0])).toContain("Associer une fraction à une partie d’un tout");
  });

  it("enregistre un examen et avertit le parent des notions sans objectif", async () => {
    const { saved, store } = memoryStore();
    const r = await executeTool(
      "enregistrer_examen",
      JSON.stringify({
        date: "2026-12-02",
        matiere: "mathematique",
        description: "Les fractions et le vocabulaire des fractions",
        objectifs: [FRACTION],
        notions_sans_objectif: ["fractions impropres"],
      }),
      initialSessionState(),
      env(store),
    );
    expect(r.ok).toBe(true);
    expect(r.output.jours_restants).toBe(1);
    expect(r.output.quand).toBe("mercredi 2 décembre 2026 (demain)");
    expect(saved.exams).toEqual([
      {
        date: "2026-12-02",
        matiere: "mathematique",
        description: "Les fractions et le vocabulaire des fractions",
        objectifs: [FRACTION],
        notionsSansObjectif: ["fractions impropres"],
      },
    ]);
    expect(saved.alerts).toHaveLength(1);
    expect(saved.alerts[0]?.motif).toBe("notion_hors_programme");
    expect(r.event).toEqual({ kind: "examen", date: "2026-12-02", matiere: "mathematique", joursRestants: 1 });
  });

  it("refuse un examen passé, trop loin, sans notion ou avec un objectif inventé", async () => {
    const { saved, store } = memoryStore();
    const exam = (over: object) =>
      executeTool(
        "enregistrer_examen",
        JSON.stringify({ date: "2026-12-02", matiere: "mathematique", description: "Fractions", objectifs: [FRACTION], ...over }),
        initialSessionState(),
        env(store),
      );
    expect((await exam({ date: "2026-11-30" })).output.erreur).toMatch(/passée/);
    expect((await exam({ date: "2027-06-30" })).output.erreur).toMatch(/trop loin/);
    expect((await exam({ date: "2026-02-30" })).output.erreur).toMatch(/Date invalide/);
    expect((await exam({ objectifs: [] })).output.erreur).toMatch(/au moins un objectif/);
    expect((await exam({ objectifs: ["fr.lexique.1"] })).output.erreur).toMatch(/absents du programme/);
    expect(saved.exams).toEqual([]);
  });

  it("compte les détours sans rappel du modèle, et avertit le parent une fois si le contenu inapproprié revient", async () => {
    const { saved, store } = memoryStore();
    let state: SessionState = initialSessionState();
    const detour = async (categorie: string) => {
      const r = await executeTool("noter_detour", JSON.stringify({ categorie }), state, env(store));
      state = r.state;
      return r;
    };
    const first = await detour("personnel");
    expect(first.needsFollowUp).toBe(false);
    expect(first.output.detours).toBe(1);
    expect(String(first.output.niveau)).toMatch(/^1er détour/);
    await detour("inapproprie");
    expect(saved.alerts).toEqual([]);
    const third = await detour("inapproprie");
    expect(third.output.parent_averti).toBe(true);
    await detour("inapproprie");
    expect(saved.alerts).toHaveLength(1);
    expect(saved.alerts[0]).toEqual({
      motif: "contenu_inapproprie_repete",
      resume: "Contenu inapproprié à 2 reprises pendant la séance.",
    });
    expect(state.detours.total).toBe(4);
  });

  it("garde l'alerte, l'observation, la pause et la fin de séance", async () => {
    const { saved, store } = memoryStore();
    const state = initialSessionState();
    const alert = await executeTool(
      "signaler_au_parent",
      '{"motif":"intimidation","resume":"Dit qu\'un élève la pousse dans la cour."}',
      state,
      env(store),
    );
    expect(alert.event).toEqual({ kind: "alerte" });
    expect(saved.alerts).toEqual([{ motif: "intimidation", resume: "Dit qu'un élève la pousse dans la cour." }]);
    await executeTool("noter_observation", '{"observation":"Adore son chat Pixel."}', state, env(store));
    expect(saved.observations).toEqual(["Adore son chat Pixel."]);
    const pause = await executeTool("pause_bouge", '{"activite":"sauts"}', state, env(store));
    expect(pause.state.moveBreaks).toEqual({ count: 1, lastAt: "2026-12-01T21:00:00.000Z" });
    const end = await executeTool("terminer_seance", '{"raison":"fin_prevue"}', state, env(store));
    expect(end.state.ended).toBe(true);
  });
});

/** Modèle factice : rend une suite d'événements par appel, et garde les requêtes reçues. */
function fakeModel(rounds: ModelEvent[][]) {
  const requests: ModelRequest[] = [];
  return {
    requests,
    callModel: async function* (request: ModelRequest) {
      requests.push(structuredClone(request));
      for (const event of rounds[requests.length - 1] ?? []) yield event;
    },
  };
}

async function collect(gen: AsyncGenerator<TurnOutput>): Promise<TurnOutput[]> {
  const out: TurnOutput[] = [];
  for await (const e of gen) out.push(e);
  return out;
}

describe("boucle d'un tour", () => {
  const request: ModelRequest = { instructions: "consignes", input: [{ role: "user", content: "Allo" }], tools: [] };

  function deps(model: ReturnType<typeof fakeModel>) {
    const { saved, store } = memoryStore();
    return {
      saved,
      deps: {
        callModel: model.callModel,
        executeTool: (name: string, args: string, state: SessionState) => executeTool(name, args, state, env(store)),
      },
    };
  }

  it("ne rappelle pas le modèle pour un outil qui note seulement, après une réponse", async () => {
    const model = fakeModel([
      [
        { type: "text_delta", delta: "Ha ! Ton chien est comique. " },
        { type: "text_delta", delta: "On revient aux fractions ?" },
        { type: "function_call", callId: "c1", name: "noter_detour", arguments: '{"categorie":"personnel"}' },
        { type: "completed" },
      ],
    ]);
    const { deps: d } = deps(model);
    const out = await collect(runTutorTurn(request, initialSessionState(), d));
    expect(model.requests).toHaveLength(1);
    const done = out.at(-1);
    expect(done).toMatchObject({ type: "done", text: "Ha ! Ton chien est comique. On revient aux fractions ?", rounds: 1, toolCalls: 1 });
    expect(done?.type === "done" && done.state.detours.total).toBe(1);
    expect(out.find((e) => e.type === "tool")).toEqual({
      type: "tool",
      name: "noter_detour",
      ok: true,
      event: { kind: "detour", total: 1 },
    });
  });

  it("renvoie le résultat d'une recherche au modèle, avec le raisonnement et l'appel", async () => {
    const reasoning = { type: "reasoning" as const, encrypted_content: "xyz", summary: [] };
    const model = fakeModel([
      [
        { type: "reasoning", item: reasoning },
        { type: "function_call", callId: "c1", name: "chercher_objectifs", arguments: '{"matiere":"mathematique","mots_cles":"fractions"}' },
        { type: "completed" },
      ],
      [{ type: "text_delta", delta: "Super, on prépare ton examen !" }, { type: "completed" }],
    ]);
    const { deps: d } = deps(model);
    const out = await collect(runTutorTurn(request, initialSessionState(), d));
    expect(model.requests).toHaveLength(2);
    const second = model.requests[1]?.input ?? [];
    expect(second.slice(0, 1)).toEqual(request.input);
    expect(second[1]).toEqual(reasoning);
    expect(second[2]).toEqual({
      type: "function_call",
      call_id: "c1",
      name: "chercher_objectifs",
      arguments: '{"matiere":"mathematique","mots_cles":"fractions"}',
    });
    expect(second[3]).toMatchObject({ type: "function_call_output", call_id: "c1" });
    expect(out.at(-1)).toMatchObject({ type: "done", text: "Super, on prépare ton examen !", rounds: 2 });
  });

  it("rappelle le modèle quand il n'a rien dit, ou quand l'appel est refusé, et sépare les textes", async () => {
    const model = fakeModel([
      [
        { type: "text_delta", delta: "Une seconde." },
        { type: "function_call", callId: "c1", name: "noter_detour", arguments: '{"categorie":"jeux"}' },
      ],
      [
        { type: "text_delta", delta: "On continue !" },
        { type: "function_call", callId: "c2", name: "noter_detour", arguments: '{"categorie":"personnel"}' },
      ],
    ]);
    const { deps: d } = deps(model);
    const out = await collect(runTutorTurn(request, initialSessionState(), d));
    expect(model.requests).toHaveLength(2);
    const second = model.requests[1]?.input ?? [];
    expect(second).toContainEqual({ role: "assistant", content: "Une seconde." });
    expect(out.at(-1)).toMatchObject({ type: "done", text: "Une seconde. On continue !", toolCalls: 2 });
  });

  it("s'arrête après le nombre maximal d'appels", async () => {
    const call: ModelEvent = { type: "function_call", callId: "c", name: "chercher_objectifs", arguments: "{}" };
    const model = fakeModel([[call], [call], [call], [call], [call]]);
    const { deps: d } = deps(model);
    const out = await collect(runTutorTurn(request, initialSessionState(), d, { maxRounds: 3 }));
    expect(model.requests).toHaveLength(3);
    expect(out.at(-1)).toMatchObject({ type: "done", text: "", rounds: 3 });
  });
});
