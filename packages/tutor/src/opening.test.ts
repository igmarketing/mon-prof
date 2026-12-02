import { loadCurriculum, objectivesForGrade, themesForCatalog } from "@mon-prof/curriculum";
import { familyForObjective } from "@mon-prof/exercises";
import { describe, expect, it } from "vitest";
import { buildTurnInput, type TurnContextInput } from "./context";
import { type LearnerInsights, learnerInsights, type SchoolNote } from "./learner";
import {
  applyChoiceClick,
  type ChoiceEnv,
  greetingLine,
  nextOpeningQuestion,
  type OpeningInput,
  renderOpening,
  schoolDayOptions,
  settleOpeningAfterTurn,
  suggestActivities,
} from "./opening";
import { initialSessionState, parseSessionState, type SessionState } from "./state";
import { executeTool, type ToolEnv, type TutorStore } from "./tools";

const catalog = objectivesForGrade(loadCurriculum(), "4e");
const themes = themesForCatalog(catalog);
const offered = new Set(catalog.filter((o) => familyForObjective(o.id) !== null).map((o) => o.id));
const TODAY = "2026-12-02"; // un mercredi
const NOW = new Date("2026-12-02T21:00:00Z");
const FRACTION = "ma.arithmetique.sens-et-ecriture-des-nombres.B.3";
const ADDITION = "ma.arithmetique.operations-sur-des-nombres.A.4.b";
const NO_INSIGHTS: LearnerInsights = { difficiles: [], reussis: [] };

function input(over: Partial<OpeningInput> = {}): OpeningInput {
  return {
    today: TODAY,
    themes,
    offered,
    exams: [],
    notes: [],
    insights: NO_INSIGHTS,
    recent: [],
    revisions: [],
    titleOf: (o) => familyForObjective(o)?.titre ?? o,
    ...over,
  };
}

function note(kind: SchoolNote["kind"], matiere: SchoolNote["matiere"], themeIds: string[], day = TODAY): SchoolNote {
  return { kind, matiere, themes: themeIds, objectifs: [], note: null, day };
}

/** Faux magasin : garde ce que le code enregistre. */
function fakeStore() {
  const saved = { exams: [] as Parameters<TutorStore["saveExam"]>[0][], notes: [] as SchoolNote[] };
  const store: Pick<TutorStore, "saveExam" | "saveSchoolNote"> = {
    saveExam: async (e) => {
      saved.exams.push(e);
    },
    saveSchoolNote: async (n) => {
      saved.notes.push({ ...n, day: TODAY });
    },
  };
  return { saved, store };
}

function choiceEnv(store: ChoiceEnv["store"], notes: SchoolNote[] = []): ChoiceEnv {
  return { today: TODAY, store, themes, offered, notes };
}

const withMood = (): SessionState => ({ ...initialSessionState(), humeur: "soleil" });

/** Met au tableau les boutons de la question suivante, puis touche celui dont le libellé est donné. */
async function click(state: SessionState, libelle: string, env: ChoiceEnv, openingInput = input()) {
  const placed = settleOpeningAfterTurn(state, openingInput, { voiceAnswerTo: null, calledTools: new Set() });
  const choice = placed.state.choix;
  const option = choice?.options.find((o) => o.libelle === libelle);
  if (choice === null || option === undefined) throw new Error(`bouton « ${libelle} » absent : ${choice?.options.map((o) => o.libelle).join(", ")}`);
  const applied = await applyChoiceClick(placed.state, choice.id, option.id, env);
  if (applied === null) throw new Error("clic refusé");
  return applied;
}

describe("ouverture guidée", () => {
  it("commence par la météo, puis les examens, ce qu'il fait en classe, ce qui est difficile et le choix du jour", () => {
    expect(nextOpeningQuestion(initialSessionState(), input())?.question).toBe("humeur");
    const s = withMood();
    expect(nextOpeningQuestion(s, input())?.question).toBe("examens");
    const afterExams = { ...s, ouverture: { ...s.ouverture, reglees: ["examens" as const] } };
    expect(nextOpeningQuestion(afterExams, input())?.question).toBe("en_classe_mathematique");
    const known = [note("en_classe", "mathematique", ["fractions"])];
    expect(nextOpeningQuestion(afterExams, input({ notes: known }))?.question).toBe("en_classe_francais");
    const both = [...known, note("en_classe", "francais", ["conjugaison"])];
    expect(nextOpeningQuestion(afterExams, input({ notes: both }))?.question).toBe("difficultes");
    const all = [...both, note("difficulte", "francais", ["conjugaison"])];
    // Des propositions existent (ce qu'il dit difficile, ce qu'il voit en classe) : le choix du jour.
    expect(nextOpeningQuestion(afterExams, input({ notes: all }))?.question).toBe("choix");
    // Rien de connu : la matière, puis les thèmes.
    const nothing = [note("en_classe", "mathematique", [], TODAY), note("en_classe", "francais", []), note("facile", "francais", [])];
    expect(nextOpeningQuestion(afterExams, input({ notes: nothing }))?.question).toBe("choix_matiere");
  });

  it("redemande ce qu'il fait en classe quand c'est vieux, d'un clic si c'est encore pareil", async () => {
    const old = [note("en_classe", "mathematique", ["fractions"], "2026-11-15"), note("en_classe", "francais", ["conjugaison"])];
    const s: SessionState = { ...withMood(), ouverture: { ...withMood().ouverture, reglees: ["examens"] } };
    const q = nextOpeningQuestion(s, input({ notes: old }));
    expect(q?.texte).toBe("En maths, c'est encore « Les fractions » en classe ?");
    expect(q?.options.map((o) => o.libelle)).toEqual(["Oui, encore", "Non, autre chose", "Je ne sais pas"]);
    const { store, saved } = fakeStore();
    const other = await click(s, "Non, autre chose", choiceEnv(store, old), input({ notes: old }));
    const grid = nextOpeningQuestion(other.state, input({ notes: old }));
    expect(grid?.question).toBe("en_classe_mathematique");
    expect(grid?.grille).toBe(true);
    expect(grid?.options.map((o) => o.libelle)).toContain("Les nombres décimaux");
    expect(saved.notes).toEqual([]);
  });

  it("note un examen par boutons : matière, date, puis notions (le code l'enregistre)", async () => {
    const { store, saved } = fakeStore();
    const env = choiceEnv(store);
    let s = withMood();
    let applied = await click(s, "Oui, en maths", env);
    expect(applied.bouton).toContain("il a un examen de maths");
    s = applied.state;
    expect(nextOpeningQuestion(s, input())?.texte).toBe("C'est quand, ton examen de maths ?");
    applied = await click(s, "Vendredi", env);
    s = applied.state;
    expect(s.ouverture.examen).toEqual({ matiere: "mathematique", date: "2026-12-04" });
    expect(nextOpeningQuestion(s, input())?.texte).toBe("Ton examen de maths, c'est sur quoi ?");
    applied = await click(s, "Les fractions", env);
    expect(saved.exams).toHaveLength(1);
    expect(saved.exams[0]).toMatchObject({ date: "2026-12-04", matiere: "mathematique" });
    expect(saved.exams[0]?.objectifs).toContain(FRACTION);
    expect(saved.exams[0]?.objectifs.every((id) => id.startsWith("ma.arithmetique"))).toBe(true);
    expect(applied.state.ouverture.reglees).toContain("examens");
    expect(applied.bouton).toContain("examen enregistré");
  });

  it("garde ce qu'il fait en classe et lui demande si c'est difficile", async () => {
    const { store, saved } = fakeStore();
    const s: SessionState = { ...withMood(), ouverture: { ...withMood().ouverture, reglees: ["examens"] } };
    const applied = await click(s, "Les fractions", choiceEnv(store));
    expect(saved.notes).toEqual([{ kind: "en_classe", matiere: "mathematique", themes: ["fractions"], objectifs: [], note: null, day: TODAY }]);
    const q = nextOpeningQuestion(applied.state, input({ notes: saved.notes }));
    expect(q?.question).toBe("ressenti");
    expect(q?.texte).toBe("« Les fractions », c'est comment pour toi ?");
    const felt = await click(applied.state, "Un peu difficile", choiceEnv(store, saved.notes), input({ notes: saved.notes }));
    expect(saved.notes.at(-1)).toMatchObject({ kind: "difficulte", themes: ["fractions"], note: "un peu difficile" });
    expect(felt.state.ouverture.suivi).toBeNull();
    // Le ressenti est connu : pas de question « difficile » générale ; on passe au français.
    expect(nextOpeningQuestion(felt.state, input({ notes: [...saved.notes].reverse() }))?.question).toBe("en_classe_francais");
  });

  it("classe les propositions du jour : examen, difficulté dite, difficulté vue, suite, classe, révision", () => {
    const exam = { id: "e1", date: "2026-12-04", matiere: "mathematique" as const, description: "fractions", objectifs: catalog.filter((o) => o.id === FRACTION), notionsSansObjectif: [] };
    const suggestions = suggestActivities(
      input({
        exams: [exam],
        notes: [note("difficulte", "francais", ["conjugaison"]), note("en_classe", "francais", ["accords"])],
        insights: { difficiles: [{ objectif: ADDITION, titre: "Addition", exercices: 4, premierCoup: 1, dernierJour: TODAY }], reussis: [] },
      }),
    );
    expect(suggestions.map((s) => [s.libelle, s.detail])).toEqual([
      ["Les fractions", "Ton examen vendredi"],
      ["La conjugaison", "Difficile pour toi"],
      ["Addition et soustraction posées", "On s'y entraîne encore"],
    ]);
    expect(suggestions[0]?.objectifs[0]).toBe(FRACTION);
    // Une seule proposition par thème.
    const same = suggestActivities(input({ notes: [note("difficulte", "mathematique", ["fractions"]), note("en_classe", "mathematique", ["fractions"])] }));
    expect(same.map((s) => s.libelle)).toEqual(["Les fractions"]);
  });

  it("le choix du jour donne la notion en cours et finit l'ouverture", async () => {
    const { store } = fakeStore();
    const notes = [note("en_classe", "mathematique", ["fractions"]), note("en_classe", "francais", ["conjugaison"]), note("facile", "francais", ["conjugaison"])];
    const s: SessionState = { ...withMood(), ouverture: { ...withMood().ouverture, reglees: ["examens"] } };
    const applied = await click(s, "Les fractions", choiceEnv(store, notes), input({ notes }));
    expect(applied.state.focus?.matiere).toBe("mathematique");
    expect(applied.state.focus?.objectifs[0] !== undefined && offered.has(applied.state.focus.objectifs[0])).toBe(true);
    expect(applied.state.ouverture.finie).toBe(true);
    // Le choix du jour reste, même quand le réchauffement change la notion en cours.
    expect(applied.state.choixDuJour).toMatchObject({ libelle: "Les fractions", matiere: "mathematique" });
    // « Autre chose » : la matière, puis les thèmes.
    const other = await click(s, "Autre chose", choiceEnv(store, notes), input({ notes }));
    expect(nextOpeningQuestion(other.state, input({ notes }))?.question).toBe("choix_matiere");
    const french = await click(other.state, "Le français", choiceEnv(store, notes), input({ notes }));
    const grid = nextOpeningQuestion(french.state, input({ notes }));
    expect(grid?.question).toBe("choix_theme");
    expect(grid?.options[0]).toMatchObject({ libelle: "La conjugaison", detail: "Comme en classe" });
  });

  it("après le tour, met au tableau la question suivante ; une réponse en parlant la règle, un détour non", () => {
    const placed = settleOpeningAfterTurn(withMood(), input(), { voiceAnswerTo: null, calledTools: new Set() });
    expect(placed.event).toMatchObject({ kind: "choix", question: "As-tu un examen bientôt ?" });
    expect(placed.state.ouverture.enCours).toEqual({ question: "examens", fois: 1 });
    // Il répond « non » en parlant : la question des examens est réglée, on passe à la classe.
    const spoken = settleOpeningAfterTurn(placed.state, input(), { voiceAnswerTo: "examens", calledTools: new Set() });
    expect(spoken.state.ouverture.reglees).toContain("examens");
    expect(spoken.event).toMatchObject({ kind: "choix", question: "En maths, vous faites quoi en classe ces temps-ci ?", grille: true });
    // Un détour : la question revient, deux fois au plus, puis on la laisse de côté.
    const detour = settleOpeningAfterTurn(placed.state, input(), { voiceAnswerTo: "examens", calledTools: new Set(["noter_detour"]) });
    expect(detour.state.ouverture.enCours).toEqual({ question: "examens", fois: 2 });
    const again = settleOpeningAfterTurn(detour.state, input(), { voiceAnswerTo: "examens", calledTools: new Set(["noter_detour"]) });
    expect(again.state.ouverture.reglees).toContain("examens");
    expect(again.state.ouverture.enCours?.question).toBe("en_classe_mathematique");
  });

  it("finit l'ouverture quand le travail commence, et laisse les boutons du prof au tableau", () => {
    const placed = settleOpeningAfterTurn(withMood(), input(), { voiceAnswerTo: null, calledTools: new Set() }).state;
    const work = settleOpeningAfterTurn(placed, input(), { voiceAnswerTo: "examens", calledTools: new Set(["proposer_exercice"]) });
    expect(work.state.ouverture.finie).toBe(true);
    expect(work.state.choix).toBeNull();
    const prof = settleOpeningAfterTurn(placed, input(), { voiceAnswerTo: "examens", calledTools: new Set(["proposer_choix"]) });
    expect(prof.event).toBeNull();
    expect(prof.state.ouverture.reglees).not.toContain("examens");
  });

  it("dit au prof quelle question poser, avec ses boutons, et quoi faire à la fin", () => {
    const placed = settleOpeningAfterTurn(withMood(), input(), { voiceAnswerTo: null, calledTools: new Set() }).state;
    const text = renderOpening(withMood(), input(), { bouton: null, voiceAnswerTo: null }).join("\n");
    expect(text).toContain("Question à poser maintenant, à la fin de ta réponse : « As-tu un examen bientôt ? »");
    expect(text).toContain("📘 Oui, en français · 🔢 Oui, en maths · 🙂 Non, pas d'examen · 🤔 Je ne sais pas");
    expect(text).toContain("Jamais de question ouverte");
    const spoken = renderOpening(placed, input(), { bouton: null, voiceAnswerTo: "examens" }).join("\n");
    expect(spoken).toContain("Il vient de te répondre en parlant, à ta question « As-tu un examen bientôt ? »");
    expect(spoken).toContain("« En maths, vous faites quoi en classe ces temps-ci ? »");
    const done = { ...placed, focus: { matiere: "mathematique" as const, objectifs: [FRACTION] }, ouverture: { ...placed.ouverture, finie: true } };
    const end = renderOpening(done, input(), { bouton: "Il a touché « 🍕 Les fractions ».", voiceAnswerTo: null }).join("\n");
    expect(end).toContain("L'ouverture est finie.");
    expect(end).toContain("lance tout de suite le réchauffement");
    expect(renderOpening(done, input(), { bouton: null, voiceAnswerTo: null })).toEqual([]);
  });

  it("propose les 5 prochains jours d'école pour la date d'un examen", () => {
    expect(schoolDayOptions(TODAY).map((o) => [o.libelle, o.valeur.kind === "date" ? o.valeur.date : o.valeur.kind])).toEqual([
      ["Demain", "2026-12-03"],
      ["Vendredi", "2026-12-04"],
      ["Lundi", "2026-12-07"],
      ["Mardi", "2026-12-08"],
      ["Mercredi", "2026-12-09"],
      ["Plus tard", "plus_tard"],
      ["Je ne sais pas", "ne_sait_pas"],
    ]);
  });

  it("dit bonjour (par le code) selon la première fois et le prof", () => {
    expect(greetingLine({ prenom: "Léa", tutorName: "Sophie", tutorFemme: true }, true, TODAY)).toBe(
      "Bonjour Léa ! Moi, c'est Sophie. Comment tu te sens aujourd'hui ?",
    );
    const lines = ["2026-12-01", "2026-12-02", "2026-12-03"].map((d) => greetingLine({ prenom: "Samuel", tutorName: "Marc", tutorFemme: false }, false, d));
    expect(new Set(lines).size).toBe(3);
    expect(lines.join(" ")).not.toMatch(/[Cc]ontente/);
  });

  it("une séance commencée avant l'ouverture guidée ne repose pas ses questions", () => {
    const { ouverture: _o, choix: _c, choixNumero: _n, ...old } = { ...initialSessionState(), childTurns: 3 };
    expect(parseSessionState(old).ouverture.finie).toBe(true);
    const { ouverture: _o2, ...fresh } = initialSessionState();
    expect(parseSessionState(fresh).ouverture.finie).toBe(false);
  });
});

describe("outils de l'ouverture", () => {
  const stored: { notes: unknown[]; exams: unknown[] } = { notes: [], exams: [] };
  const env: ToolEnv = {
    catalog,
    today: TODAY,
    now: NOW,
    store: {
      saveExercise: async () => "ex-1",
      saveAlert: async () => undefined,
      saveObservation: async () => undefined,
      saveExam: async (e) => {
        stored.exams.push(e);
      },
      saveSchoolNote: async (n) => {
        stored.notes.push(n);
      },
    },
    child: { prenom: "Léa", fille: true },
    newSeed: () => 1,
    ouverture: input(),
  };

  it("proposer_choix met des boutons au tableau (les siens ou les thèmes de l'année)", async () => {
    const free = await executeTool(
      "proposer_choix",
      JSON.stringify({ question: "Une pause ou plus facile ?", options: [{ libelle: "Une pause", icone: "🤸" }, { libelle: "Plus facile", icone: "🪜" }] }),
      initialSessionState(),
      env,
    );
    expect(free.ok).toBe(true);
    expect(free.needsFollowUp).toBe(false);
    expect(free.event).toMatchObject({ kind: "choix", question: "Une pause ou plus facile ?", options: [{ libelle: "Une pause", icone: "🤸" }, { libelle: "Plus facile" }] });
    expect(free.state.choix?.source).toBe("prof");
    const grid = await executeTool("proposer_choix", JSON.stringify({ question: "Quel thème ?", type: "themes", matiere: "francais" }), initialSessionState(), env);
    expect(grid.event.kind === "choix" && grid.event.grille).toBe(true);
    expect(grid.event.kind === "choix" && grid.event.options.map((o) => o.libelle)).toContain("La conjugaison");
    const bad = await executeTool("proposer_choix", JSON.stringify({ question: "Quoi ?" }), initialSessionState(), env);
    expect(bad.ok).toBe(false);
  });

  it("noter_ecole vérifie les thèmes, garde la note et règle la question de l'ouverture", async () => {
    const s = withMood();
    const result = await executeTool("noter_ecole", JSON.stringify({ type: "en_classe", matiere: "francais", themes: ["conjugaison"], precision: "l'imparfait" }), s, env);
    expect(result.ok).toBe(true);
    expect(stored.notes.at(-1)).toEqual({ kind: "en_classe", matiere: "francais", themes: ["conjugaison"], objectifs: [], note: "l'imparfait" });
    expect(result.state.ouverture.reglees).toContain("en_classe_francais");
    const unknown = await executeTool("noter_ecole", JSON.stringify({ type: "difficulte", matiere: "francais", themes: ["fractions"] }), s, env);
    expect(unknown.ok).toBe(false);
  });

  it("enregistrer_examen prend les thèmes de l'année et règle la question des examens", async () => {
    const result = await executeTool(
      "enregistrer_examen",
      JSON.stringify({ date: "2026-12-04", matiere: "mathematique", description: "Examen de fractions vendredi", themes: ["fractions"] }),
      withMood(),
      env,
    );
    expect(result.ok).toBe(true);
    expect((stored.exams.at(-1) as { objectifs: string[] }).objectifs).toContain(FRACTION);
    expect(result.state.ouverture.reglees).toContain("examens");
    expect(String(result.output.suite)).toContain("En maths, vous faites quoi en classe ces temps-ci ?");
  });
});

describe("contexte du prof", () => {
  it("contient le programme de l'année par thèmes, ce qu'il dit de l'école et l'ouverture", () => {
    const base: TurnContextInput = {
      child: {
        firstName: "Léa",
        sex: "female",
        ageYears: 9,
        grade: "4e",
        tutorName: "Sophie",
        tutorAvatar: "femme",
        adhd: true,
        sessionMinutes: 20,
        breakEveryMinutes: 8,
        moveBreaks: true,
        repeatedGrades: [],
        helps: null,
        discourages: null,
        interests: null,
      },
      today: TODAY,
      now: NOW,
      sessionStartedAt: NOW,
      state: withMood(),
      exams: [],
      focus: [],
      catalog,
      justAnswered: false,
      progressFacts: [],
      memories: [],
      history: [],
      latest: { kind: "message", text: "Ma météo : ☀️ Super" },
      ouverture: input({ notes: [note("en_classe", "mathematique", ["fractions"], "2026-11-30")] }),
      ouvertureTour: { bouton: null, voiceAnswerTo: null },
    };
    const items = buildTurnInput(base);
    const session = items[1] !== undefined && "content" in items[1] && typeof items[1].content === "string" ? items[1].content : "";
    expect(session).toContain("# Programme de l'année");
    expect(session).toContain("- 🍕 Les fractions [fractions]");
    expect(session).toContain("- En classe en maths : Les fractions, dit il y a 2 jours.");
    expect(session).toContain("- En classe en français : inconnu (à demander).");
    expect(session).toContain("# Dernières séances");
    const moment = items.at(-2);
    expect(moment !== undefined && "content" in moment ? moment.content : "").toContain("« As-tu un examen bientôt ? »");
    // Le choix du jour reste visible au prof pendant toute la séance.
    const withChoice = buildTurnInput({
      ...base,
      state: { ...withMood(), choixDuJour: { libelle: "La conjugaison", matiere: "francais", objectifs: ["fr.grammaire-phrase.conjugaison.4.1"] } },
    });
    const sessionWithChoice = withChoice[1] !== undefined && "content" in withChoice[1] && typeof withChoice[1].content === "string" ? withChoice[1].content : "";
    expect(sessionWithChoice).toContain("# Choix du jour (choisi avec lui à l'ouverture)");
    expect(sessionWithChoice).toContain("« La conjugaison » (français)");
    expect(sessionWithChoice).toContain("- [fr.grammaire-phrase.conjugaison.4.1]");
    // Taille raisonnable pour chaque tour (le programme est gardé en cache par le modèle).
    expect(session.length).toBeLessThan(30_000);
  });

  it("repère ce qui est difficile et ce qu'il réussit dans ses réponses vérifiées", () => {
    const attempts = [
      ...Array.from({ length: 4 }, (_, i) => ({ day: TODAY, objectif: ADDITION, correct: i === 0, firstTry: true })),
      ...Array.from({ length: 5 }, () => ({ day: TODAY, objectif: FRACTION, correct: true, firstTry: true })),
    ];
    const found = learnerInsights(attempts, [], NOW, (o) => o);
    expect(found.difficiles.map((d) => [d.objectif, d.premierCoup, d.exercices])).toEqual([[ADDITION, 1, 4]]);
    expect(found.reussis.map((d) => d.objectif)).toEqual([FRACTION]);
  });
});
