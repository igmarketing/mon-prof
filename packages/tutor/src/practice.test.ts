import { frenchDataForGrade, loadCurriculum, objectivesForGrade } from "@mon-prof/curriculum";
import { describe, expect, it } from "vitest";
import {
  applyAnswer,
  buildTurnInput,
  computeProgressFacts,
  EVAL_CHILDREN,
  executeTool,
  initialSessionState,
  looksLikeAnswer,
  recommendedLevel,
  regenerate,
  renderExercise,
  renderOfferedExercises,
  type SessionState,
  type ToolEnv,
  toolDefinitions,
  type TutorStore,
} from "./index";

const catalog = objectivesForGrade(loadCurriculum(), "4e");
const ADDITION = "ma.arithmetique.operations-sur-des-nombres.A.4.b";
const FRACTION = "ma.arithmetique.sens-et-ecriture-des-nombres.B.3";

function env(): { env: ToolEnv; exercises: Parameters<TutorStore["saveExercise"]>[0][] } {
  const exercises: Parameters<TutorStore["saveExercise"]>[0][] = [];
  return {
    exercises,
    env: {
      catalog,
      today: "2026-12-01",
      now: new Date("2026-12-01T21:00:00Z"),
      child: { prenom: "Samuel", fille: false },
      newSeed: () => 7,
      store: {
        saveExercise: async (e) => {
          exercises.push(e);
          return `ex-${exercises.length}`;
        },
        saveAlert: async () => {},
        saveObservation: async () => {},
        saveExam: async () => {},
      },
    },
  };
}

async function propose(state: SessionState, args: object) {
  const { env: e, exercises } = env();
  const result = await executeTool("proposer_exercice", JSON.stringify(args), state, e);
  return { result, exercises };
}

describe("proposer_exercice", () => {
  it("génère l'exercice, l'enregistre, l'affiche, sans donner la réponse au prof", async () => {
    const { result, exercises } = await propose(initialSessionState(), { objectif: ADDITION, niveau: 2 });
    expect(result.ok).toBe(true);
    expect(result.needsFollowUp).toBe(true);
    expect(exercises).toHaveLength(1);
    const ex = result.state.exercise;
    expect(ex).toMatchObject({ id: "ex-1", objectif: ADDITION, niveau: 2, graine: 7, tentatives: 0, resolu: false, saisie: "pave" });
    expect(result.event).toMatchObject({ kind: "exercice", id: "ex-1", consigne: "Calcule.", saisie: "pave", niveau: 2, francais: false });
    // Le modèle reçoit la consigne et le tableau, pas la réponse.
    const output = JSON.stringify(result.output);
    expect(output).toContain(ex?.enonce.replace(/ /g, "\\u202f") ?? "?");
    expect(output).not.toContain(ex?.reponseTexte ?? "?");
    expect(String(result.output.visuel_d_aide)).toMatch(/^Addition posée/);
  });

  it("met le thème des intérêts de l'enfant dans la situation, accordée selon l'enfant", async () => {
    const { result } = await propose(initialSessionState(), { objectif: ADDITION, niveau: 1, theme: "cartes Pokémon" });
    expect(result.state.exercise?.enonce).toMatch(/^Samuel a .* cartes Pokémon\. Il en reçoit/);
    const bad = await propose(initialSessionState(), { objectif: ADDITION, theme: "12 cartes" });
    expect(bad.result.ok).toBe(false);
  });

  it("refuse un objectif sans exercice généré, ou absent du programme validé", async () => {
    const french = catalog.find((o) => o.matiere === "francais")?.id ?? "";
    const r = await propose(initialSessionState(), { objectif: french });
    expect(r.result.ok).toBe(false);
    expect(String(r.result.output.erreur)).toMatch(/Exercices offerts/);
    expect((await propose(initialSessionState(), { objectif: "ma.inventee.1" })).result.ok).toBe(false);
  });

  it("prend le niveau conseillé par le code quand le modèle n'en donne pas", async () => {
    const state = { ...initialSessionState(), levels: { [ADDITION]: 2 as const }, consecutiveSuccesses: 3 };
    expect(recommendedLevel(state, ADDITION)).toBe(3);
    expect(recommendedLevel({ ...state, consecutiveSuccesses: 0, consecutiveErrors: 2 }, ADDITION)).toBe(1);
    expect(recommendedLevel(initialSessionState(), ADDITION)).toBe(1);
    const { result } = await propose(state, { objectif: ADDITION });
    expect(result.state.exercise?.niveau).toBe(3);
  });
});

describe("réponses de l'enfant", () => {
  async function withExercise(objectif: string, niveau: 1 | 2 | 3) {
    const { result } = await propose(initialSessionState(), { objectif, niveau });
    return result.state;
  }

  it("vérifie une bonne réponse dite en mots et tient les compteurs", async () => {
    const state = await withExercise(ADDITION, 1);
    const answer = state.exercise?.reponseTexte ?? "";
    const applied = applyAnswer({ ...state, consecutiveErrors: 1 }, `ça fait ${answer}`);
    expect(applied?.result.statut).toBe("juste");
    expect(applied?.state.exercise).toMatchObject({ tentatives: 1, resolu: true, dernier: { statut: "juste" } });
    expect(applied?.state).toMatchObject({ consecutiveErrors: 0, consecutiveSuccesses: 1, levels: { [ADDITION]: 1 } });
    expect(applied?.attempt).toMatchObject({ exerciseId: "ex-1", objectif: ADDITION, correct: true, tentative: 1 });
    // Exercice réussi : une autre réponse n'est plus une tentative.
    expect(applyAnswer(applied?.state ?? state, "12")).toBeNull();
  });

  it("suit l'échelle d'indices, puis donne la bonne réponse au prof après quatre essais ratés", async () => {
    let state = await withExercise(ADDITION, 2);
    const exercise = regenerate(state.exercise ?? (() => { throw new Error(); })());
    const wrong = String((exercise?.erreursConnues[0]?.centiemes ?? 0) / 100);
    const first = applyAnswer(state, wrong);
    expect(first?.result).toMatchObject({ statut: "faux", remarque: "retenue oubliée" });
    state = first?.state ?? state;
    let moment = buildTurnInput({
      child: EVAL_CHILDREN.garcon,
      today: "2026-12-01",
      now: new Date("2026-12-01T21:05:00Z"),
      sessionStartedAt: new Date("2026-12-01T21:00:00Z"),
      state,
      exams: [],
      focus: [],
      catalog,
      justAnswered: true,
      progressFacts: [],
      memories: [],
      history: [],
      latest: { kind: "message", text: wrong },
    }).at(-2);
    let text = moment && "content" in moment && typeof moment.content === "string" ? moment.content : "";
    expect(text).toContain("Réponse de l'enfant à ce tour-ci");
    expect(text).toContain("Vérification du code : PAS ENCORE JUSTE. Erreur reconnue : retenue oubliée.");
    expect(text).not.toContain(state.exercise?.reponseTexte ?? "?");

    expect(text).toContain("indice 1 : une question qui oriente");
    const momentAfter = (s: typeof state) => {
      const item = buildTurnInput({
        child: EVAL_CHILDREN.garcon,
        today: "2026-12-01",
        now: new Date("2026-12-01T21:06:00Z"),
        sessionStartedAt: new Date("2026-12-01T21:00:00Z"),
        state: s,
        exams: [],
        focus: [],
        catalog,
        justAnswered: true,
        progressFacts: [],
        memories: [],
        history: [],
        latest: { kind: "message", text: "0" },
      }).at(-2);
      return item && "content" in item && typeof item.content === "string" ? item.content : "";
    };
    state = applyAnswer(state, "0")?.state ?? state;
    text = momentAfter(state);
    expect(text).toContain("indice 2 : un visuel");
    expect(text).not.toContain(state.exercise?.reponseTexte ?? "?");
    state = applyAnswer(state, "1")?.state ?? state;
    text = momentAfter(state);
    expect(text).toContain(`indice 3 : fais la première étape avec lui (« ${state.exercise?.premiereEtape} »)`);
    expect(state.exercise?.premiereEtape).toMatch(/^Les unités d'abord/);
    state = applyAnswer(state, "2")?.state ?? state;
    text = momentAfter(state);
    expect(text).toContain(`Solution (après 4 essais) : ${state.exercise?.reponseTexte}`);
    expect(state.consecutiveErrors).toBe(4);
  });

  it("accepte une fraction équivalente et ignore une réponse illisible", async () => {
    const state = await withExercise(FRACTION, 1);
    expect(applyAnswer(state, "je sais pas")).toBeNull();
    const ex = state.exercise;
    const [num, den] = (ex?.reponseTexte ?? "1/2").split("/").map(Number);
    expect(applyAnswer(state, `${(num ?? 1) * 2} sur ${(den ?? 2) * 2}`)?.result.statut).toBe("juste");
  });

  it("ne prend pas une question ni une longue phrase pour une réponse", () => {
    expect(looksLikeAnswer("42")).toBe(true);
    expect(looksLikeAnswer("je pense que c'est quarante-deux")).toBe(true);
    expect(looksLikeAnswer("C'est quoi 1/4?")).toBe(false);
    expect(looksLikeAnswer("Est-ce que je peux avoir un indice pour le 7 + 8 parce que je comprends pas")).toBe(false);
  });

  it("une demande d'aide ou « je sais pas » n'est jamais une réponse fausse", () => {
    // Essai du 2 décembre 2026 : « Presque ! Essaie encore. » à une demande de visuel.
    expect(looksLikeAnswer("Je comprends toujours pas, montre-moi autrement")).toBe(false);
    expect(looksLikeAnswer("Fais-moi un dessin")).toBe(false);
    expect(looksLikeAnswer("Je sais pas")).toBe(false);
    expect(looksLikeAnswer("Je veux faire du français")).toBe(false);
    // Un ou deux mots restent une réponse (le mot d'une dictée peut être « dessin »).
    expect(looksLikeAnswer("dessin")).toBe(true);
    expect(looksLikeAnswer("intrépides")).toBe(true);
    expect(looksLikeAnswer("c'est 12")).toBe(true);
  });
});

describe("visuels du prof", () => {
  it("montre le visuel de l'exercice en cours, avec ses vrais nombres", async () => {
    const { result } = await propose(initialSessionState(), { objectif: ADDITION, niveau: 2 });
    const { env: e } = env();
    const shown = await executeTool("montrer_aide_visuelle", "{}", result.state, e);
    expect(shown.ok).toBe(true);
    expect(shown.needsFollowUp).toBe(false);
    expect(shown.event).toMatchObject({ kind: "visuel", spec: { type: "operation_posee", montrerResultat: false } });
    const none = await executeTool("montrer_aide_visuelle", "{}", initialSessionState(), e);
    expect(none.ok).toBe(false);
  });

  it("dessine un visuel créé par le prof s'il est cohérent, sinon dit pourquoi", async () => {
    const { env: e } = env();
    const ok = await executeTool(
      "afficher_visuel",
      JSON.stringify({ visuel: { type: "fraction_forme", forme: "cercle", parts: 4, colorees: 3 } }),
      initialSessionState(),
      e,
    );
    expect(ok.event).toMatchObject({ kind: "visuel", description: "Cercle partagé en 4 parts égales, 3 colorées." });
    const bad = await executeTool(
      "afficher_visuel",
      JSON.stringify({ visuel: { type: "fraction_forme", forme: "cercle", parts: 4, colorees: 6 } }),
      initialSessionState(),
      e,
    );
    expect(bad.ok).toBe(false);
    expect(String(bad.output.erreur)).toMatch(/parts colorées/);
  });

  it("décrit au modèle chaque type de visuel dans la définition de l'outil", () => {
    const tool = toolDefinitions().find((t) => t.name === "afficher_visuel");
    expect(tool?.description).toContain("droite_numerique");
    expect(JSON.stringify(tool?.parameters)).toContain("blocs_base10");
  });
});

describe("contexte de pratique", () => {
  it("liste les exercices offerts pour l'année, ceux de l'examen en premier", () => {
    const fraction = catalog.find((o) => o.id === FRACTION);
    if (!fraction) throw new Error("objectif manquant");
    const session = buildTurnInput({
      child: EVAL_CHILDREN.fille,
      today: "2026-12-01",
      now: new Date("2026-12-01T21:00:00Z"),
      sessionStartedAt: new Date("2026-12-01T21:00:00Z"),
      state: initialSessionState(),
      exams: [{ date: "2026-12-02", matiere: "mathematique", description: "Fractions", objectifs: [fraction], notionsSansObjectif: [] }],
      focus: [],
      catalog,
      justAnswered: false,
      progressFacts: [],
      memories: [],
      history: [],
      latest: { kind: "start" },
    })[1];
    const text = session && "content" in session && typeof session.content === "string" ? session.content : "";
    const list = text.slice(text.indexOf("# Exercices offerts"));
    const lines = list.split("\n").filter((l) => l.startsWith("- ["));
    expect(lines.length).toBeGreaterThanOrEqual(13);
    expect(lines[0]).toContain(`[${FRACTION}] Fraction d'un groupe d'objets — EXAMEN À VENIR`);
  });
});

describe("faits de progrès", () => {
  const titleOf = (id: string) => (id === ADDITION ? "Addition posée" : "Fractions");

  it("compare aujourd'hui avec la dernière fois, et compte les jours de pratique", () => {
    const facts = computeProgressFacts({
      today: "2026-12-01",
      streak: 4,
      practiceDays: ["2026-11-27", "2026-11-30", "2026-12-01", "2026-11-20"],
      titleOf,
      attempts: [
        { day: "2026-11-30", objectif: ADDITION, correct: false, firstTry: true },
        { day: "2026-11-30", objectif: ADDITION, correct: true, firstTry: false },
        { day: "2026-11-30", objectif: ADDITION, correct: true, firstTry: true },
        { day: "2026-12-01", objectif: ADDITION, correct: true, firstTry: true },
        { day: "2026-12-01", objectif: ADDITION, correct: true, firstTry: true },
        { day: "2026-12-01", objectif: FRACTION, correct: true, firstTry: true },
      ],
    });
    expect(facts).toEqual([
      "4 bonnes réponses de suite pendant cette séance.",
      "Addition posée : 1 sur 2 hier, 2 sur 2 aujourd'hui.",
      "Première bonne réponse du premier coup en « Fractions ».",
      "3 jours de pratique cette semaine.",
    ]);
  });

  it("ne cite rien sans réponse vérifiée", () => {
    expect(computeProgressFacts({ today: "2026-12-01", streak: 1, practiceDays: ["2026-12-01"], titleOf, attempts: [] })).toEqual([]);
  });
});

describe("exercices de français", () => {
  const francais = frenchDataForGrade(loadCurriculum(), "4e");
  const DICTEE = "fr.code-graphique.systeme-orthographique.1.2";
  const CONJUGAISON = "fr.grammaire-phrase.classes-de-mots.1.5.3";

  async function proposeFr(state: SessionState, args: object) {
    const { env: e } = env();
    return executeTool("proposer_exercice", JSON.stringify(args), state, { ...e, francais });
  }

  it("dictée : le prof ne reçoit jamais le mot, le tableau a un bouton pour l'entendre", async () => {
    for (const seed of [3, 7, 11, 19, 23]) {
      const { env: e } = env();
      const result = await executeTool("proposer_exercice", JSON.stringify({ objectif: DICTEE, niveau: 1 }), initialSessionState(), {
        ...e,
        francais,
        newSeed: () => seed,
      });
      expect(result.ok).toBe(true);
      const ex = result.state.exercise;
      const word = ex?.reponse?.kind === "mot" ? (ex.reponse.attendus[0] ?? "?") : "?";
      expect(ex?.aDire).toContain(word);
      // Un exercice de français : le tableau l'écrit avec la police de lecture.
      expect(result.event).toMatchObject({ kind: "exercice", saisie: "texte", ecoute: true, francais: true });
      expect(JSON.stringify(result.output)).not.toMatch(new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, "u"));
      expect(JSON.stringify(result.event)).not.toMatch(new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, "u"));
      expect(result.state.focus).toEqual({ matiere: "francais", objectifs: [DICTEE] });
      // L'état du moment non plus ne contient pas le mot.
      const state = result.state;
      const context = renderExercise(state, false).join("\n");
      expect(context).toContain("Dictée : le tableau fait entendre le mot");
      expect(context).not.toMatch(new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, "u"));
    }
  });

  it("vérifie la réponse avec la réponse gardée, sans régénérer l'exercice", async () => {
    const result = await proposeFr(initialSessionState(), { objectif: CONJUGAISON, niveau: 1 });
    const ex = result.state.exercise;
    if (ex === null || ex.reponse?.kind !== "mot") throw new Error("conjugaison attendue");
    // Une graine changée ne change rien : la réponse vient de l'exercice gardé.
    const state = { ...result.state, exercise: { ...ex, graine: ex.graine + 1 } };
    expect(applyAnswer(state, ex.reponse.attendus[0] ?? "")?.result.statut).toBe("juste");
    const wrong = applyAnswer(state, "zzz");
    expect(wrong?.result.statut).toBe("faux");
  });

  it("conjugaison : donne le temps choisi avec l'enfant", async () => {
    const result = await proposeFr(initialSessionState(), { objectif: CONJUGAISON, temps: "futur-simple" });
    expect(result.ok).toBe(true);
    expect(result.state.exercise?.consigne).toMatch(/à l'indicatif futur simple\.$/);
    expect((await proposeFr(initialSessionState(), { objectif: CONJUGAISON, temps: "passe-simple" })).ok).toBe(false);
  });

  it("ne propose le français qu'avec les données validées de l'année", async () => {
    expect((await proposeFr(initialSessionState(), { objectif: CONJUGAISON })).ok).toBe(true);
    const { env: e } = env();
    expect((await executeTool("proposer_exercice", JSON.stringify({ objectif: CONJUGAISON }), initialSessionState(), e)).ok).toBe(false);
    const withFrench = renderOfferedExercises(catalog, new Set(), francais).join("\n");
    const without = renderOfferedExercises(catalog, new Set()).join("\n");
    expect(withFrench).toContain(`[${DICTEE}]`);
    expect(without).not.toContain(`[${DICTEE}]`);
  });

  it("garde un ancien exercice (sans réponse gardée) vérifiable par régénération", async () => {
    const result = await propose(initialSessionState(), { objectif: ADDITION, niveau: 1 });
    const ex = result.result.state.exercise;
    if (ex === null) throw new Error("exercice absent");
    const { reponse: _r, erreursConnues: _e, visuel: _v, ...old } = ex;
    const state = { ...result.result.state, exercise: old };
    expect(applyAnswer(state, ex.reponseTexte)?.result.statut).toBe("juste");
  });
});

describe("manipuler et montrer étape par étape", () => {
  const COLORIER = "ma.arithmetique.sens-et-ecriture-des-nombres.B.2";

  it("l'exercice à manipuler arrive au tableau sans sa réponse, et le prof sait quoi faire faire", async () => {
    const { result } = await propose(initialSessionState(), { objectif: COLORIER, niveau: 1 });
    expect(result.ok).toBe(true);
    const ex = result.state.exercise;
    expect(ex?.saisie).toBe("manipuler");
    expect(result.event).toMatchObject({ kind: "exercice", saisie: "manipuler", manipulation: { kind: "colorier" } });
    expect(JSON.stringify(result.event)).not.toContain('"centiemes"');
    const context = renderExercise(result.state, false).join("\n");
    expect(context).toContain("l'enfant répond en manipulant : colorier des parts");
    expect(context).toContain("Seule sa réponse au tableau compte");
    // La bonne quantité, envoyée par le tableau, est juste.
    const answer = String((ex?.reponse?.kind === "nombre" ? ex.reponse.centiemes : 0) / 100);
    expect(applyAnswer(result.state, answer)?.result.statut).toBe("juste");
  });

  it("dit au tableau combien d'étapes a le visuel, et au prof ce qu'est une étape", async () => {
    const { result } = await propose(initialSessionState(), { objectif: ADDITION, niveau: 2 });
    const { env: e } = env();
    const shown = await executeTool("montrer_aide_visuelle", "{}", result.state, e);
    expect(shown.event).toMatchObject({ kind: "visuel", etapes: 4 });
    const tool = toolDefinitions().find((t) => t.name === "afficher_visuel");
    expect(tool?.description).toContain("<etape/>");
    expect(tool?.description).toContain("operation_posee (");
    expect(tool?.description).toMatch(/étape : chaque colonne, des unités vers la gauche/);
  });
});
