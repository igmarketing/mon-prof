import {
  attempts,
  type DatabaseHandle,
  exams,
  exercises,
  PARENT_ALERT_REASONS,
  parentAlerts,
  sessionEvents,
  SUBJECTS,
  tutoringSessions,
} from "@mon-prof/db";
import { createTestDatabase } from "@mon-prof/db/testing";
import { ALERT_REASONS, MATIERES, type ModelEvent, type ModelRequest } from "@mon-prof/tutor";
import { asc, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TurnEvent } from "@/lib/speech/types";
import { createChildSchema } from "@/lib/forms/child";
import { ChatGptApiError } from "../chatgpt/errors";
import { createChild } from "../children/repository";
import { FALLBACK_LINES, runTutorTurnForChild, type Speaker, type TutorTurnDeps } from "./orchestrator";
import { closeOpenSessions, listAlerts, listMiniExams, listUpcomingExams, unseenAlertCounts } from "./repository";
import { tutorInstructions } from "./resources";

let handle: DatabaseHandle;
let childId: string;

/** Données d'enfant fictives, faciles à repérer si elles fuyaient dans un journal. */
const SECRET = {
  firstName: "Zéphirine",
  interests: "le curling lunaire",
  message: "Mon voisin Barnabé me fait peur",
  alert: "Dit que son voisin Barnabé lui fait peur.",
  observation: "Adore le curling lunaire.",
};

beforeEach(async () => {
  handle = await createTestDatabase();
  childId = await createChild(
    handle.db,
    createChildSchema.parse({
      firstName: SECRET.firstName,
      sex: "female",
      birthDate: "2017-03-14",
      grade: "4",
      schoolYear: "2026-2027",
      repeatedGrades: [],
      adhd: "on",
      sessionMinutes: "20",
      breakEveryMinutes: "8",
      moveBreaks: "on",
      tutorCharacter: "femme-tresse",
      voiceSpeed: "normal",
      textSize: "normal",
      interests: SECRET.interests,
    }),
  );
});

afterEach(async () => {
  await handle.close();
  vi.restoreAllMocks();
});

const NOW = new Date("2026-12-01T21:00:00Z");
const FRACTION = "ma.arithmetique.sens-et-ecriture-des-nombres.B.3";

/** Modèle factice : une suite d'événements par appel ; garde les requêtes reçues. */
function fakeModel(rounds: (ModelEvent[] | Error)[]) {
  const requests: ModelRequest[] = [];
  const callModel = async function* (request: ModelRequest): AsyncGenerator<ModelEvent> {
    requests.push(structuredClone(request));
    const round = rounds[requests.length - 1] ?? [];
    if (round instanceof Error) throw round;
    for (const event of round) yield event;
  };
  return { requests, callModel };
}

const say = (text: string): ModelEvent => ({ type: "text_delta", delta: text });
const call = (name: string, args: object, callId = `c-${name}`): ModelEvent => ({
  type: "function_call",
  callId,
  name,
  arguments: JSON.stringify(args),
});

function deps(model: ReturnType<typeof fakeModel>, speaker: Speaker | null = null): TutorTurnDeps {
  return {
    db: handle.db,
    now: () => NOW,
    instructions: tutorInstructions(),
    callModel: model.callModel,
    speakerFor: () => speaker,
    model: { model: "modele-test", effort: "high", serviceTier: null },
    newSeed: () => 7,
  };
}

async function turn(
  model: ReturnType<typeof fakeModel>,
  request: {
    sessionId?: string | null;
    start?: boolean;
    text?: string;
    image?: string;
    answer?: { exerciseId: string; value: string };
    via?: "voix" | "ecrit";
    humeur?: "soleil" | "nuage" | "pluie";
    choix?: { id: string; option: string };
  },
  speaker: Speaker | null = null,
): Promise<TurnEvent[]> {
  const events: TurnEvent[] = [];
  await runTutorTurnForChild(
    {
      childId,
      sessionId: request.sessionId ?? null,
      start: request.start ?? false,
      text: request.text,
      image: request.image,
      answer: request.answer,
      via: request.via,
      humeur: request.humeur,
      choix: request.choix,
    },
    deps(model, speaker),
    (e) => events.push(e),
  );
  return events;
}

function sessionIdOf(events: TurnEvent[]): string {
  const e = events.find((x) => x.type === "session");
  if (e?.type !== "session") throw new Error("pas de séance");
  return e.sessionId;
}

function contentOf(request: ModelRequest | undefined, index: number): string {
  const item = request?.input[index];
  return item !== undefined && "content" in item && typeof item.content === "string" ? item.content : "";
}

describe("tour du prof", () => {
  it("ouvre la séance : salutation du code tout de suite, puis le prof après la météo, avec le contexte en couches", async () => {
    // Début : le code dit bonjour et le tableau demande la météo ; le modèle n'est pas appelé.
    const unused = fakeModel([[say("Ne devrait pas parler.")]]);
    const events = await turn(unused, { start: true });
    expect(unused.requests).toHaveLength(0);
    expect(events.map((e) => e.type)).toEqual(["session", "plan", "delta", "done"]);
    const greeting = `Bonjour ${SECRET.firstName} ! Moi, c'est Camille. Comment tu te sens aujourd'hui ?`;
    const done = events.at(-1);
    expect(done?.type === "done" ? done.text : "").toBe(greeting);
    const rows = await handle.db.select().from(sessionEvents).orderBy(asc(sessionEvents.seq));
    expect(rows.map((r) => [r.kind, r.text])).toEqual([["prof", greeting]]);

    // La météo touchée : un seul tour du prof, qui réagit et pose la première question de l'ouverture.
    const model = fakeModel([[say("Une journée de soleil, super ! As-tu un examen bientôt ?")]]);
    const mood = await turn(model, { sessionId: sessionIdOf(events), text: "Ma météo : ☀️ Super", humeur: "soleil" });
    const request = model.requests[0];
    expect(request?.instructions).toBe(tutorInstructions());
    expect(request?.tools.map((t) => t.name)).toEqual(expect.arrayContaining(["enregistrer_examen", "proposer_choix", "noter_ecole"]));
    expect(contentOf(request, 0)).toContain(`Prénom : ${SECRET.firstName}. C'est une fille`);
    expect(contentOf(request, 0)).toContain("4e année du primaire");
    expect(contentOf(request, 1)).toContain("Date du jour : mardi 1er décembre 2026");
    expect(contentOf(request, 1)).toContain("# Programme de l'année");
    expect(request?.input).toContainEqual({ role: "assistant", content: greeting });
    const moment = contentOf(request, (request?.input.length ?? 0) - 2);
    expect(moment).toContain("# Ouverture de la séance");
    expect(moment).toContain("« As-tu un examen bientôt ? »");
    // Les boutons de la question arrivent au tableau, après la voix du prof.
    const choice = mood.find((e) => e.type === "tool" && e.event.kind === "choix");
    expect(choice).toMatchObject({ name: "ouverture", event: { kind: "choix", question: "As-tu un examen bientôt ?" } });
  });

  it("guide l'enfant par boutons : un examen noté par le code, puis ce qu'il fait en classe", async () => {
    const start = await turn(fakeModel([]), { start: true });
    const sessionId = sessionIdOf(start);
    const mood = await turn(fakeModel([[say("Super ! As-tu un examen bientôt ?")]]), { sessionId, text: "Ma météo : ☀️ Super", humeur: "soleil" });
    const pickIn = (events: TurnEvent[], libelle: string) => {
      const shown = events.filter((e) => e.type === "tool" && e.event.kind === "choix").at(-1);
      if (shown?.type !== "tool" || shown.event.kind !== "choix") throw new Error("pas de boutons");
      const option = shown.event.options.find((o) => o.libelle === libelle);
      if (option === undefined) throw new Error(`bouton ${libelle} absent`);
      return { id: shown.event.id, option: option.id };
    };
    const yes = await turn(fakeModel([[say("D'accord ! C'est quand ?")]]), { sessionId, text: "🔢 Oui, en maths", choix: pickIn(mood, "Oui, en maths") });
    const when = await turn(fakeModel([[say("Et c'est sur quoi ?")]]), { sessionId, text: "📅 Demain", choix: pickIn(yes, "Demain") });
    const model = fakeModel([[say("C'est noté ! En maths, vous faites quoi en classe ?")]]);
    const what = await turn(model, { sessionId, text: "🍕 Les fractions", choix: pickIn(when, "Les fractions") });
    // Le code a enregistré l'examen lui-même, sans appel d'outil du prof.
    const saved = await listUpcomingExams(handle.db, childId, "2026-12-01");
    expect(saved).toMatchObject([{ subject: "mathematique", examDate: "2026-12-02" }]);
    expect(saved[0]?.objectiveIds).toContain(FRACTION);
    const moment = contentOf(model.requests[0], (model.requests[0]?.input.length ?? 0) - 2);
    expect(moment).toContain("examen enregistré, maths, mercredi 2 décembre 2026 (demain), sur « Les fractions »");
    expect(moment).toContain("« En maths, vous faites quoi en classe ces temps-ci ? »");
    expect(what.find((e) => e.type === "tool" && e.event.kind === "choix")).toMatchObject({
      event: { question: "En maths, vous faites quoi en classe ces temps-ci ?", grille: true },
    });
    // L'historique garde le libellé du bouton comme message de l'enfant.
    const rows = await handle.db.select().from(sessionEvents).where(eq(sessionEvents.kind, "enfant")).orderBy(asc(sessionEvents.seq));
    expect(rows.map((r) => r.text)).toEqual(["Ma météo : ☀️ Super", "🔢 Oui, en maths", "📅 Demain", "🍕 Les fractions"]);
  });

  it("garde la météo de l'humeur, la dit au prof et montre le plan de séance au tableau", async () => {
    const first = await turn(fakeModel([[say("Salut ! Comment ça va ?")]]), { start: true });
    const plan = first.find((e) => e.type === "plan");
    expect(plan?.type === "plan" && plan.plan.etapes.map((e) => e.id)).toEqual(["accueil", "rechauffement", "notion", "pause", "pratique", "defi", "bilan"]);
    expect(plan?.type === "plan" && plan.plan.etapes[0]?.courante).toBe(true);
    expect(plan?.type === "plan" && plan.plan.semaine).toHaveLength(7);
    const model = fakeModel([[say("Une journée de soleil, super !")]]);
    const events = await turn(model, { sessionId: sessionIdOf(first), text: "Ma météo : ☀️ Super", humeur: "soleil" });
    const moment = (model.requests[0]?.input ?? []).map((i) => ("content" in i && typeof i.content === "string" ? i.content : "")).join(" ");
    expect(moment).toContain("Météo de l'humeur : ☀️ Super");
    const last = events.filter((e) => e.type === "plan").at(-1);
    expect(last?.type === "plan" && last.plan.humeur).toBe("soleil");
  });

  it("reprend la séance : historique, détour compté par le code, escalade au tour suivant", async () => {
    const first = await turn(fakeModel([]), { start: true });
    const sessionId = sessionIdOf(first);
    const model = fakeModel([
      [say("Ha, ton chat est drôle ! "), say("On revient aux fractions ?"), call("noter_detour", { categorie: "personnel" })],
      [say("Encore deux questions, puis on bouge !")],
    ]);
    const second = await turn(model, { sessionId, text: "Mon chat a mangé une mouche!" });
    expect(sessionIdOf(second)).toBe(sessionId);
    expect(second).toContainEqual({ type: "tool", name: "noter_detour", ok: true, event: { kind: "detour", total: 1 } });
    // Outil qui note seulement, après une réponse : pas de deuxième appel au modèle.
    expect(model.requests).toHaveLength(1);
    const input = model.requests[0]?.input ?? [];
    expect(input).toContainEqual({ role: "assistant", content: expect.stringContaining(`Bonjour ${SECRET.firstName} !`) });
    expect(input.at(-1)).toEqual({ role: "user", content: "Mon chat a mangé une mouche!" });

    const [session] = await handle.db.select().from(tutoringSessions).where(eq(tutoringSessions.id, sessionId));
    expect(session?.state).toMatchObject({ childTurns: 1, detours: { total: 1 } });

    await turn(model, { sessionId, text: "Pis mon chien aussi!" });
    expect(contentOf(model.requests[1], (model.requests[1]?.input.length ?? 0) - 2)).toContain(
      "S'il sort du sujet à ce tour-ci : 2e détour",
    );
  });

  it("enregistre un examen annoncé, puis le montre au prof avec les jours restants", async () => {
    const model = fakeModel([
      [call("chercher_objectifs", { matiere: "mathematique", mots_cles: "fractions" })],
      [
        call("enregistrer_examen", {
          date: "2026-12-02",
          matiere: "mathematique",
          description: "Les fractions",
          objectifs: [FRACTION],
          notions_sans_objectif: ["fractions impropres"],
        }),
      ],
      [say("C'est noté pour demain ! On commence par les pizzas ?")],
    ]);
    const events = await turn(model, { text: "J'ai un examen de maths demain sur les fractions." });
    expect(model.requests).toHaveLength(3);
    // Après l'examen annoncé en parlant, l'ouverture passe à la question suivante (boutons au tableau).
    expect(events.filter((e) => e.type === "tool").map((e) => (e.type === "tool" ? e.event.kind : ""))).toEqual([
      "recherche",
      "examen",
      "choix",
    ]);
    const saved = await listUpcomingExams(handle.db, childId, "2026-12-01");
    expect(saved).toMatchObject([
      { subject: "mathematique", examDate: "2026-12-02", objectiveIds: [FRACTION], unmatchedNotions: ["fractions impropres"] },
    ]);
    const alerts = await listAlerts(handle.db, childId);
    expect(alerts.map((a) => a.reason)).toEqual(["notion_hors_programme"]);

    const next = fakeModel([[say("On s'y met !")]]);
    await turn(next, { sessionId: sessionIdOf(events), text: "Go!" });
    const context = contentOf(next.requests[0], 1);
    expect(context).toContain("Mathématique, mercredi 2 décembre 2026 (demain) : « Les fractions »");
    expect(context).toContain(`[${FRACTION}]`);
    expect(context).toContain("Sans objectif du programme : fractions impropres");
  });

  it("garde la notion choisie dans le contexte des tours suivants", async () => {
    const model = fakeModel([[call("choisir_notion", { matiere: "mathematique", objectifs: [FRACTION] })], [say("Regarde ma pizza.")]]);
    const events = await turn(model, { text: "On fait des fractions." });
    const next = fakeModel([[say("Bien vu !")]]);
    await turn(next, { sessionId: sessionIdOf(events), text: "Un quart." });
    expect(contentOf(next.requests[0], 1)).toContain(`# Notion en cours\n\n- [${FRACTION}]`);
  });

  it("n'écrit aucune donnée d'enfant dans les journaux (alerte, observation, message, erreur)", async () => {
    const spies = [
      vi.spyOn(console, "log"),
      vi.spyOn(console, "info"),
      vi.spyOn(console, "warn"),
      vi.spyOn(console, "error"),
      vi.spyOn(console, "debug"),
      vi.spyOn(process.stdout, "write"),
      vi.spyOn(process.stderr, "write"),
    ];
    const model = fakeModel([
      [
        say("Merci de me le dire. C'est important d'en parler à un adulte de confiance."),
        call("signaler_au_parent", { motif: "peur", resume: SECRET.alert }),
        call("noter_observation", { observation: SECRET.observation }),
      ],
      new ChatGptApiError(500, "server_error", "Erreur du serveur"),
      new ChatGptApiError(500, "server_error", "Erreur du serveur"),
    ]);
    const events = await turn(model, { text: SECRET.message });
    await turn(model, { sessionId: sessionIdOf(events), text: SECRET.message });

    for (const spy of spies) {
      const written = spy.mock.calls.map((args) => args.map(String).join(" ")).join("\n");
      for (const secret of Object.values(SECRET)) expect(written).not.toContain(secret);
    }
    // Les données sont bien en base.
    expect((await listAlerts(handle.db, childId)).map((a) => a.summary)).toEqual([SECRET.alert]);
    const rows = await handle.db.select().from(sessionEvents);
    expect(rows.some((r) => r.kind === "observation" && r.text === SECRET.observation)).toBe(true);
    expect(rows.filter((r) => r.kind === "enfant").map((r) => r.text)).toEqual([SECRET.message, SECRET.message]);
  });

  it("réessaie une fois une coupure avant le premier mot", async () => {
    const model = fakeModel([new ChatGptApiError(null, "stream_ended_without_completion", "Coupure"), [say("Me revoilà !")]]);
    const events = await turn(model, { text: "Allo?" });
    expect(model.requests).toHaveLength(2);
    expect(events.some((e) => e.type === "error")).toBe(false);
    expect(events.at(-1)).toMatchObject({ type: "done", text: "Me revoilà !" });
  });

  it("dit une phrase du code quand le forfait est épuisé ou que le modèle ne dit rien", async () => {
    const limit = fakeModel([new ChatGptApiError(429, "subscription_sharing_usage_limit_exceeded", "Limite")]);
    const events = await turn(limit, { text: "Allo?" });
    expect(limit.requests).toHaveLength(1);
    expect(events).toContainEqual(expect.objectContaining({ type: "error", code: "subscription_sharing_usage_limit_exceeded" }));
    expect(events.at(-1)).toMatchObject({ type: "done", text: FALLBACK_LINES.usageLimit });

    const silent = fakeModel([[{ type: "completed" }]]);
    expect((await turn(silent, { text: "Allo?" })).at(-1)).toMatchObject({ type: "done", text: FALLBACK_LINES.empty });
  });

  it("retire les balises de la voix et les rattache aux phrases pour l'avatar", async () => {
    const spoken: string[] = [];
    const speaker: Speaker = {
      voice: "fr-CA-SylvieNeural",
      playbackRate: 1,
      synthesize: async (text) => {
        spoken.push(text);
        return { audio: Buffer.from("mp3"), visemes: [], words: [], durationMs: 500 };
      },
    };
    const model = fakeModel([[say('<emotion nom="joie"/>Bravo, tu as trouvé ! <geste nom="poin'), say('ter"/>Regarde le tableau.')]]);
    const events = await turn(model, { text: "Trois quarts!" }, speaker);
    expect(spoken).toEqual(["Bravo, tu as trouvé !", "Regarde le tableau."]);
    const sentences = events.flatMap((e) => (e.type === "sentence" ? [e.sentence] : []));
    expect(sentences.map((s) => s.cues)).toEqual([
      [{ cue: { kind: "emotion", name: "joie" }, at: 0 }],
      [{ cue: { kind: "geste", name: "pointer" }, at: 0 }],
    ]);
    const deltas = events.flatMap((e) => (e.type === "delta" ? [e.text] : [])).join("");
    expect(deltas).not.toContain("<");
    const done = events.at(-1);
    expect(done?.type === "done" && done.metrics.sentences).toBe(2);
  });

  it("ouvre une nouvelle séance si l'identifiant appartient à un autre enfant", async () => {
    const other = await createChild(
      handle.db,
      createChildSchema.parse({
        firstName: "Samuel",
        sex: "male",
        birthDate: "2016-05-02",
        grade: "3",
        schoolYear: "2026-2027",
        repeatedGrades: [],
        sessionMinutes: "20",
        breakEveryMinutes: "8",
        moveBreaks: "on",
        tutorCharacter: "homme-boucles",
        voiceSpeed: "normal",
        textSize: "normal",
      }),
    );
    const events: TurnEvent[] = [];
    await runTutorTurnForChild(
      { childId: other, sessionId: null, start: true },
      deps(fakeModel([[say("Salut Samuel !")]])),
      (e) => events.push(e),
    );
    const mine = await turn(fakeModel([[say("Salut !")]]), { sessionId: sessionIdOf(events), start: true });
    expect(sessionIdOf(mine)).not.toBe(sessionIdOf(events));
  });
});

describe("exercices corrigés par le code", () => {
  const ADDITION = "ma.arithmetique.operations-sur-des-nombres.A.4.b";

  async function withExercise() {
    const model = fakeModel([
      [say("Je te prépare un défi !"), call("proposer_exercice", { objectif: ADDITION, niveau: 2 })],
      [say("Regarde le tableau. Combien ça fait ?")],
    ]);
    const events = await turn(model, { text: "Je veux faire des additions." });
    const shown = events.find((e) => e.type === "tool" && e.event.kind === "exercice");
    if (shown?.type !== "tool" || shown.event.kind !== "exercice") throw new Error("pas d'exercice");
    const [row] = await handle.db.select().from(exercises).where(eq(exercises.id, shown.event.id));
    return { sessionId: sessionIdOf(events), exerciseId: shown.event.id, answer: row?.answer ?? "", events, model };
  }

  it("enregistre l'exercice et l'envoie au tableau, sans la réponse dans les messages au modèle", async () => {
    const { exerciseId, answer, model, events } = await withExercise();
    const [row] = await handle.db.select().from(exercises).where(eq(exercises.id, exerciseId));
    expect(row).toMatchObject({ objectiveId: ADDITION, family: "calcul-pose", level: 2, seed: 7 });
    expect(JSON.stringify(model.requests)).not.toContain(answer);
    expect(events.filter((e) => e.type === "delta").map((e) => (e.type === "delta" ? e.text : "")).join("")).toBe(
      "Je te prépare un défi !\nRegarde le tableau. Combien ça fait ?",
    );
  });

  it("vérifie une réponse au pavé avant d'appeler le modèle, et la garde en base", async () => {
    const { sessionId, exerciseId, answer } = await withExercise();
    const model = fakeModel([[say("Bravo, tu as bien aligné les colonnes !")]]);
    const events = await turn(model, { sessionId, answer: { exerciseId, value: answer.replace(/\u202f/g, "") } });
    const verification = events.find((e) => e.type === "verification");
    expect(verification).toMatchObject({ type: "verification", exerciseId, statut: "juste", tentative: 1 });
    // La vérification part avant le premier mot du prof.
    expect(events.findIndex((e) => e.type === "verification")).toBeLessThan(events.findIndex((e) => e.type === "delta"));
    const moment = contentOf(model.requests[0], (model.requests[0]?.input.length ?? 0) - 2);
    expect(moment).toContain("Réponse de l'enfant à ce tour-ci");
    expect(moment).toContain("Vérification du code : JUSTE.");
    const rows = await handle.db.select().from(attempts);
    expect(rows).toMatchObject([{ exerciseId, correct: true, attemptNumber: 1, channel: "pave" }]);
    const [session] = await handle.db.select().from(tutoringSessions).where(eq(tutoringSessions.id, sessionId));
    expect(session?.state).toMatchObject({ consecutiveSuccesses: 1, exercise: { resolu: true, tentatives: 1 } });
  });

  it("mini-examen : le code pose les 5 questions, garde le résultat et rouvre une question manquée", async () => {
    const model = fakeModel([[say("Mini-examen : cinq questions !"), call("lancer_mini_examen", { objectifs: [ADDITION] })], [say("Question 1 : calcule.")]]);
    const events = await turn(model, { text: "Je veux faire un mini-examen." });
    const sessionId = sessionIdOf(events);
    let shown = events.find((e) => e.type === "tool" && e.event.kind === "exercice");
    for (let i = 1; i <= 5; i++) {
      if (shown?.type !== "tool" || shown.event.kind !== "exercice") throw new Error(`question ${i} absente`);
      expect(shown.event.examen).toEqual({ numero: i, total: 5 });
      const [row] = await handle.db.select().from(exercises).where(eq(exercises.id, shown.event.id));
      const value = i % 2 === 0 ? "1" : (row?.answer ?? "").replace(/\u202f/g, "");
      const next = await turn(fakeModel([[say("Noté !")]]), { sessionId, answer: { exerciseId: shown.event.id, value } });
      expect(next.find((e) => e.type === "verification")).toMatchObject({ statut: i % 2 === 0 ? "faux" : "juste", tentative: 1 });
      shown = next.find((e) => e.type === "tool" && e.event.kind === "exercice");
    }
    // Après la 5e : la première question manquée revient, hors examen, pour la reprendre avec les indices.
    expect(shown?.type === "tool" && shown.event.kind === "exercice" && shown.event.examen).toBeNull();
    expect(await listMiniExams(handle.db, childId)).toMatchObject([
      { successes: 3, total: 5, parNotion: [{ objectif: ADDITION, reussites: 3, questions: 5 }] },
    ]);
    const [session] = await handle.db.select().from(tutoringSessions).where(eq(tutoringSessions.id, sessionId));
    expect(session?.state).toMatchObject({ miniExam: { fini: true, annonce: false }, plan: { etape: "defi", defi: { bonus: true } } });
  });

  it("vérifie une réponse dite à voix haute, mais pas une question qui contient un nombre", async () => {
    const { sessionId, exerciseId } = await withExercise();
    const question = await turn(fakeModel([[say("Bonne question !")]]), { sessionId, text: "C'est quoi le 1 en haut?", via: "voix" });
    expect(question.some((e) => e.type === "verification")).toBe(false);
    const wrong = await turn(fakeModel([[say("Presque ! Regarde les retenues.")]]), { sessionId, text: "ça fait trois", via: "voix" });
    expect(wrong.find((e) => e.type === "verification")).toMatchObject({ exerciseId, statut: "faux", lu: "3" });
    const rows = await handle.db.select().from(attempts);
    expect(rows).toMatchObject([{ correct: false, channel: "voix" }]);
  });

  it("donne au prof des faits de progrès tirés des réponses vérifiées", async () => {
    const { sessionId, exerciseId, answer } = await withExercise();
    await turn(fakeModel([[say("Bien joué !")]]), { sessionId, answer: { exerciseId, value: answer } });
    const next = fakeModel([[say("On continue ?")]]);
    await turn(next, { sessionId, text: "On continue!" });
    const context = contentOf(next.requests[0], 1);
    expect(context).toContain("Faits de progrès (les seuls que tu peux citer)");
    expect(context).toContain("Première bonne réponse du premier coup en « Addition et soustraction posées »");
  });
});

describe("espace parent", () => {
  it("compte les alertes non lues par enfant", async () => {
    await handle.db.insert(parentAlerts).values([
      { childId, reason: "peur", summary: "a" },
      { childId, reason: "tristesse", summary: "b", seenAt: new Date() },
    ]);
    expect((await unseenAlertCounts(handle.db)).get(childId)).toBe(1);
  });

  it("ferme les séances ouvertes quand l'enfant arrête pour aujourd'hui", async () => {
    const [open] = await handle.db.insert(tutoringSessions).values({ childId, state: {} }).returning();
    const earlier = new Date("2026-11-30T20:00:00Z");
    await handle.db.insert(tutoringSessions).values({ childId, state: {}, endedAt: earlier });
    expect(await closeOpenSessions(handle.db, childId, NOW)).toEqual([open.id]);
    const rows = await handle.db.select().from(tutoringSessions).where(eq(tutoringSessions.childId, childId));
    expect(rows.map((r) => r.endedAt?.getTime()).sort()).toEqual([earlier.getTime(), NOW.getTime()]);
    expect(await closeOpenSessions(handle.db, childId, NOW)).toEqual([]);
  });

  it("garde un seul examen par jour et par matière", async () => {
    const values = { childId, subject: "mathematique" as const, examDate: "2026-12-02", description: "x" };
    await handle.db.insert(exams).values(values);
    await expect(handle.db.insert(exams).values(values)).rejects.toThrow();
  });
});

describe("cohérence entre la base et le prof", () => {
  it("a les mêmes motifs d'alerte et les mêmes matières", () => {
    expect([...PARENT_ALERT_REASONS]).toEqual([...ALERT_REASONS]);
    expect([...SUBJECTS]).toEqual([...MATIERES]);
  });
});
