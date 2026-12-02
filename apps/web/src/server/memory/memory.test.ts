import {
  attempts,
  children,
  type DatabaseHandle,
  exams,
  exercises,
  mastery,
  parentAlerts,
  schoolNotes,
  schoolYears,
  sessionEvents,
  tutoringSessions,
} from "@mon-prof/db";
import { createTestDatabase } from "@mon-prof/db/testing";
import { childBankPrefix, type ModelEvent, type ModelRequest, profileBankId, yearBankId } from "@mon-prof/tutor";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TurnEvent } from "@/lib/speech/types";
import { confirmsChildName, createChildSchema } from "@/lib/forms/child";
import { deleteChildEverywhere } from "../children/delete";
import { createChild, getChild } from "../children/repository";
import { runTutorTurnForChild, type TutorTurnDeps } from "../tutor/orchestrator";
import { tutorInstructions } from "../tutor/resources";
import { HindsightClient, HindsightError, hindsightConfigFromEnv } from "./hindsight";
import { ChildMemory, forgetEnsuredBanks, type MemoryChild } from "./service";

/** Données fictives, faciles à repérer si elles fuyaient dans un journal. */
const SECRET = { firstName: "Zéphirine", souvenir: "Son lama s'appelle Barnabé." };
const KEY = "cle-de-test-0123456789";
const NOW = new Date("2026-12-01T21:00:00Z");
const ADDITION = "ma.arithmetique.operations-sur-des-nombres.A.4.b";

/** Faux Hindsight 1.3 : juste assez de l'API pour le client (routes vérifiées contre la vraie). */
class FakeHindsight {
  banks = new Map<string, { retain_mission?: string; reflect_mission?: string }>();
  models = new Map<string, Map<string, { id: string; name: string; content: string; last_refreshed_at: string | null; last_refresh_failed_at: string | null }>>();
  retained: { bank: string; body: { items: { content: string; context: string; document_id: string; tags: string[] }[]; async: boolean } }[] = [];
  recalls: { bank: string; query: string }[] = [];
  invalidated: { bank: string; id: string; reason: string }[] = [];
  refreshed: string[] = [];
  deleted: string[] = [];
  recallResults: string[] = [];
  failRetain = false;
  down = false;
  calls: string[] = [];

  fetch = async (url: string, init: RequestInit): Promise<Response> => {
    if (this.down) throw new TypeError("fetch failed");
    const auth = (init.headers as Record<string, string>).Authorization;
    if (auth !== `Bearer ${KEY}`) return new Response(JSON.stringify({ detail: "Invalid API key" }), { status: 401 });
    const { pathname, searchParams } = new URL(url);
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    this.calls.push(`${method} ${pathname}`);
    const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
    if (pathname === "/health") return json({ status: "healthy" });
    if (pathname === "/v1/default/banks" && method === "GET") {
      // La vraie recherche est large (nom, alias) : le client filtre lui-même le préfixe.
      const q = (searchParams.get("q") ?? "").slice(0, 8);
      const ids = [...this.banks.keys()].filter((id) => id.includes(q));
      return json({ banks: ids.map((bank_id) => ({ bank_id, name: bank_id })), total: ids.length, limit: 100, offset: 0 });
    }
    const m = /^\/v1\/default\/banks\/([^/]+)(\/.*)?$/.exec(pathname);
    if (m === null) return json({ detail: "Not Found" }, 404);
    const bank = m[1] as string;
    const rest = m[2] ?? "";
    const models = this.models.get(bank);
    if (rest === "" && method === "PUT") {
      this.banks.set(bank, body);
      if (!this.models.has(bank)) this.models.set(bank, new Map());
      return json({ bank_id: bank });
    }
    if (rest === "" && method === "DELETE") {
      // Comme Hindsight 1.3 : 200 même si la banque n'existe pas.
      this.banks.delete(bank);
      this.models.delete(bank);
      this.deleted.push(bank);
      return json({ success: true, message: `Bank '${bank}' and all associated data deleted successfully`, deleted_count: 0 });
    }
    if (!this.banks.has(bank) || models === undefined) return json({ detail: `Bank ${bank} not found` }, 404);
    if (rest === "/stats") return json({ bank_id: bank });
    if (rest === "/mental-models" && method === "POST") {
      models.set(String(body.id), { id: String(body.id), name: String(body.name), content: "", last_refreshed_at: null, last_refresh_failed_at: null });
      return json({ mental_model_id: body.id, operation_id: "op" });
    }
    if (rest === "/mental-models" && method === "GET") return json({ items: [...models.values()], total: models.size, limit: 100, offset: 0 });
    const mm = /^\/mental-models\/([^/]+)(\/refresh)?$/.exec(rest);
    if (mm !== null) {
      const model = models.get(mm[1] as string);
      if (model === undefined) return json({ detail: "Not Found" }, 404);
      if (mm[2] !== undefined) {
        this.refreshed.push(model.id);
        return json({ operation_id: "op", status: "queued" });
      }
      return json(model);
    }
    if (rest === "/memories" && method === "POST") {
      if (this.failRetain) return json({ detail: "Fact extraction failed: chatgpt provider unavailable" }, 500);
      this.retained.push({ bank, body: body as FakeHindsight["retained"][number]["body"] });
      return json({ success: true, bank_id: bank, items_count: 1, async: false });
    }
    if (rest === "/memories/recall") {
      this.recalls.push({ bank, query: String(body.query) });
      return json({ results: this.recallResults.map((text, i) => ({ id: `r${i}`, text, type: "observation" })) });
    }
    if (rest === "/memories/list") {
      const limit = Number(searchParams.get("limit"));
      return json({ items: [{ id: "m1", text: SECRET.souvenir, fact_type: "observation", state: "active" }].slice(0, limit), total: 1, limit, offset: 0 });
    }
    const patch = /^\/memories\/([^/]+)$/.exec(rest);
    if (patch !== null && method === "PATCH") {
      this.invalidated.push({ bank, id: patch[1] as string, reason: String(body.reason) });
      return json({ id: patch[1] });
    }
    return json({ detail: "Not Found" }, 404);
  };

  setModel(bank: string, id: string, content: string) {
    const model = this.models.get(bank)?.get(id);
    if (model !== undefined) Object.assign(model, { content, last_refreshed_at: "2026-12-01T20:00:00Z" });
  }
}

const CHILD_FORM = {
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
};

let handle: DatabaseHandle;
let childId: string;
let fake: FakeHindsight;
let memory: ChildMemory;

beforeEach(async () => {
  forgetEnsuredBanks();
  handle = await createTestDatabase();
  childId = await createChild(handle.db, createChildSchema.parse(CHILD_FORM));
  fake = new FakeHindsight();
  memory = new ChildMemory(handle.db, new HindsightClient({ url: "http://hindsight:8888", apiKey: KEY }, fake.fetch));
});

afterEach(async () => {
  await handle.close();
  vi.restoreAllMocks();
});

async function memoryChild(): Promise<MemoryChild> {
  const child = await getChild(handle.db, childId);
  if (child === null) throw new Error("profil");
  return child;
}

function fakeModel(rounds: ModelEvent[][]) {
  const requests: ModelRequest[] = [];
  const callModel = async function* (request: ModelRequest): AsyncGenerator<ModelEvent> {
    requests.push(structuredClone(request));
    for (const event of rounds[requests.length - 1] ?? []) yield event;
  };
  return { requests, callModel };
}
const say = (text: string): ModelEvent => ({ type: "text_delta", delta: text });
const call = (name: string, args: object): ModelEvent => ({ type: "function_call", callId: `c-${name}`, name, arguments: JSON.stringify(args) });

async function turn(model: ReturnType<typeof fakeModel>, request: { sessionId?: string | null; start?: boolean; text?: string; answer?: { exerciseId: string; value: string } }) {
  const events: TurnEvent[] = [];
  const pending: Promise<unknown>[] = [];
  const deps: TutorTurnDeps = {
    db: handle.db,
    now: () => NOW,
    instructions: tutorInstructions(),
    callModel: model.callModel,
    speakerFor: () => null,
    model: { model: "modele-test", effort: "high", serviceTier: null },
    newSeed: () => 7,
    memory,
    waitUntil: (work) => pending.push(work),
  };
  await runTutorTurnForChild(
    { childId, sessionId: request.sessionId ?? null, start: request.start ?? false, text: request.text, answer: request.answer },
    deps,
    (e) => events.push(e),
  );
  await Promise.all(pending);
  const session = events.find((e) => e.type === "session");
  return { events, sessionId: session?.type === "session" ? session.sessionId : "" };
}

const allText = (request: ModelRequest | undefined) =>
  (request?.input ?? []).map((i) => ("content" in i && typeof i.content === "string" ? i.content : "")).join("\n");

describe("client Hindsight", () => {
  it("lit HINDSIGHT_URL et HINDSIGHT_API_KEY ; sans URL, pas de mémoire", () => {
    expect(hindsightConfigFromEnv({})).toBeNull();
    expect(hindsightConfigFromEnv({ HINDSIGHT_URL: "http://hindsight:8888/", HINDSIGHT_API_KEY: " k " })).toEqual({ url: "http://hindsight:8888", apiKey: "k" });
  });

  it("refuse une mauvaise clé, sans donnée d'enfant dans le message d'erreur", async () => {
    const bad = new HindsightClient({ url: "http://hindsight:8888", apiKey: "mauvaise" }, fake.fetch);
    const error = await bad.mentalModels(profileBankId(childId)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HindsightError);
    expect((error as HindsightError).status).toBe(401);
    expect((error as Error).message).not.toContain(childId);
  });

  it("une réponse inattendue est refusée par Zod", async () => {
    const weird = new HindsightClient({ url: "http://h", apiKey: null }, async () => new Response(JSON.stringify({ items: "x" }), { status: 200 }));
    await expect(weird.mentalModels(profileBankId(childId))).rejects.toThrow("Réponse inattendue");
  });

  it("injoignable : une erreur, jamais une attente sans fin", async () => {
    fake.down = true;
    await expect(memory.startSession(await memoryChild(), 100)).rejects.toThrow("injoignable");
    expect(await memory.health()).toBe(false);
  });
});

describe("banques de l'enfant", () => {
  it("crée les deux banques, leurs missions et les 8 modèles mentaux, une seule fois", async () => {
    const child = await memoryChild();
    await memory.ensureBanks(child);
    expect([...fake.banks.keys()]).toEqual([profileBankId(childId), yearBankId(childId, "2026-2027")]);
    expect(fake.banks.get(profileBankId(childId))?.retain_mission).toContain("Retiens, en français");
    expect(fake.models.get(profileBankId(childId))?.size).toBe(5);
    expect(fake.models.get(yearBankId(childId, "2026-2027"))?.size).toBe(3);
    const before = fake.calls.length;
    await memory.ensureBanks(child);
    expect(fake.calls.length).toBe(before);
    // Pas d'année d'avant : rien à semer.
    expect(fake.retained).toEqual([]);
  });

  it("nouvelle année : la banque commence avec les notions pas encore maîtrisées l'année d'avant", async () => {
    const [previous] = await handle.db.insert(schoolYears).values({ childId, grade: 3, label: "2025-2026", active: false }).returning();
    if (previous === undefined) throw new Error("année");
    const card = { due: new Date("2026-06-01T12:00:00Z"), difficulty: 5, state: 2, reps: 2, lapses: 0, attempts: 4, successes: 2 };
    await handle.db.insert(mastery).values([
      { childId, schoolYearId: previous.id, objectiveId: ADDITION, stability: 2.5, ...card },
      { childId, schoolYearId: previous.id, objectiveId: "ma.arithmetique.sens-et-ecriture-des-nombres.B.3", stability: 60, ...card },
    ]);
    await memory.ensureBanks(await memoryChild(), NOW);
    expect(fake.retained).toHaveLength(1);
    expect(fake.retained[0]?.bank).toBe(yearBankId(childId, "2026-2027"));
    const content = fake.retained[0]?.body.items[0]?.content ?? "";
    expect(content).toContain("2025-2026 (3e année)");
    expect(content).toContain("Addition et soustraction posées : en apprentissage.");
    expect(content).not.toContain("B.3");
  });

  it("début de séance : seulement les modèles mentaux qui disent quelque chose", async () => {
    const child = await memoryChild();
    await memory.ensureBanks(child);
    fake.setModel(profileBankId(childId), "sujets-preferes", SECRET.souvenir);
    fake.setModel(profileBankId(childId), "rituels", "Je n'ai aucune information sur ce sujet.");
    const read = await memory.startSession(child);
    expect(read).toEqual({ notes: [{ banque: "profil", titre: "Ses sujets préférés", texte: SECRET.souvenir }], notions: [] });
  });
});

describe("séances envoyées à la mémoire", () => {
  async function finishedSession() {
    const start = await turn(fakeModel([]), { start: true });
    const exercise = await turn(
      fakeModel([[say("Je te prépare un défi !"), call("proposer_exercice", { objectif: ADDITION, niveau: 1 })], [say("Combien ça fait ?")]]),
      { sessionId: start.sessionId, text: "Je veux faire des additions." },
    );
    const shown = exercise.events.find((e) => e.type === "tool" && e.event.kind === "exercice");
    if (shown?.type !== "tool" || shown.event.kind !== "exercice") throw new Error("exercice");
    await turn(fakeModel([[say("Presque !")]]), { sessionId: start.sessionId, answer: { exerciseId: shown.event.id, value: "1" } });
    return { sessionId: start.sessionId, exerciseId: shown.event.id };
  }

  it("à la fin de la séance : le résumé du code et la conversation partent aux deux banques", async () => {
    const { sessionId } = await finishedSession();
    expect(fake.retained).toEqual([]);
    await turn(fakeModel([[say("Bravo pour ton effort, à demain !"), call("terminer_seance", { raison: "fin_prevue" })]]), {
      sessionId,
      text: "J'ai fini !",
    });
    expect(fake.retained.map((r) => r.bank)).toEqual([profileBankId(childId), yearBankId(childId, "2026-2027")]);
    const item = fake.retained[0]?.body.items[0];
    expect(fake.retained[0]?.body.async).toBe(false);
    expect(item?.document_id).toBe(`seance-${sessionId}`);
    expect(item?.context).toContain("« Prof »");
    expect(item?.content).toContain(`Élève : ${SECRET.firstName} (une fille, 4e année)`);
    // La salutation du code fait partie de la séance.
    expect(item?.content).toContain(`Prof : Bonjour ${SECRET.firstName} !`);
    expect(item?.content).toContain("Élève : Je veux faire des additions.");
    expect(item?.content).toContain("- Addition et soustraction posées : 0 juste sur 1.");
    expect(item?.content).toContain("[Vérification du code : pas encore juste");
    const [row] = await handle.db.select().from(tutoringSessions).where(eq(tutoringSessions.id, sessionId));
    expect(row?.memoryRetainedAt).not.toBeNull();
  });

  it("Hindsight sans connexion au modèle : la séance reste à envoyer, puis part au passage suivant", async () => {
    const { sessionId } = await finishedSession();
    fake.failRetain = true;
    expect(await memory.retainSession(sessionId)).toBe(false);
    const [failed] = await handle.db.select().from(tutoringSessions).where(eq(tutoringSessions.id, sessionId));
    // Hindsight sans modèle (HTTP 500) : ce n'est pas la faute de la séance, aucun essai n'est compté.
    expect(failed).toMatchObject({ memoryRetainedAt: null, memoryAttempts: 0 });
    fake.failRetain = false;
    // Séance encore active (dernière activité récente) : le passage attend qu'elle soit finie.
    expect(await memory.sweep(new Date(NOW.getTime() + 5 * 60_000))).toBe(0);
    expect(await memory.sweep(new Date(NOW.getTime() + 25 * 60_000))).toBe(1);
    const [sent] = await handle.db.select().from(tutoringSessions).where(eq(tutoringSessions.id, sessionId));
    expect(sent?.memoryRetainedAt).not.toBeNull();
  });

  it("une séance sans message de l'enfant n'envoie rien", async () => {
    const { sessionId } = await turn(fakeModel([]), { start: true });
    expect(await memory.retainSession(sessionId)).toBe(true);
    expect(fake.retained).toEqual([]);
  });

  it("rien des souvenirs ni de l'enfant dans les journaux", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((level) => vi.spyOn(console, level));
    await memory.ensureBanks(await memoryChild());
    fake.setModel(profileBankId(childId), "sujets-preferes", SECRET.souvenir);
    const { sessionId } = await finishedSession();
    fake.failRetain = true;
    await memory.retainSession(sessionId);
    const printed = spies.flatMap((s) => s.mock.calls.flat()).map(String).join("\n");
    expect(printed).not.toContain(SECRET.firstName);
    expect(printed).not.toContain(SECRET.souvenir);
  });
});

describe("la mémoire dans les tours du prof", () => {
  it("le prof reçoit ses souvenirs au début, et des souvenirs sur la notion au tour suivant", async () => {
    await memory.ensureBanks(await memoryChild());
    fake.setModel(profileBankId(childId), "sujets-preferes", SECRET.souvenir);
    // La mémoire se lit pendant la salutation du code ; le prof la reçoit dès son premier tour.
    const { sessionId } = await turn(fakeModel([]), { start: true });
    fake.recallResults = ["Oublie souvent la retenue ; les blocs base 10 l'aident."];
    const model = fakeModel([[say("Je te prépare un défi !"), call("proposer_exercice", { objectif: ADDITION, niveau: 1 })], [say("À toi !")]]);
    await turn(model, { sessionId, text: "Des additions !" });
    expect(allText(model.requests[0])).toContain(`Ses sujets préférés : ${SECRET.souvenir}`);
    expect(fake.recalls).toHaveLength(1);
    expect(fake.recalls[0]?.bank).toBe(yearBankId(childId, "2026-2027"));
    const next = fakeModel([[say("On continue !")]]);
    await turn(next, { sessionId, text: "Ok" });
    expect(allText(next.requests[0])).toContain("Souvenir sur « Addition et soustraction posées » : Oublie souvent la retenue");
    // Même notion : on ne cherche pas une deuxième fois.
    expect(fake.recalls).toHaveLength(1);
  });

  it("rappeler_memoire cherche dans les deux banques", async () => {
    fake.recallResults = [SECRET.souvenir];
    await memory.ensureBanks(await memoryChild());
    const model = fakeModel([[say("Je regarde ça !"), call("rappeler_memoire", { question: "le nom de son lama" })], [say("Barnabé, bien sûr !")]]);
    const { events } = await turn(model, { text: "Tu te souviens de mon lama?" });
    expect(events).toContainEqual({ type: "tool", name: "rappeler_memoire", ok: true, event: { kind: "memoire", trouves: 1 } });
    expect(fake.recalls.map((r) => r.bank)).toEqual([profileBankId(childId), yearBankId(childId, "2026-2027")]);
    expect(JSON.stringify(model.requests[1]?.input)).toContain(SECRET.souvenir);
  });

  it("si la mémoire ne répond pas, la séance continue sans souvenirs", async () => {
    fake.down = true;
    const start = await turn(fakeModel([]), { start: true });
    const model = fakeModel([[say("Salut !")]]);
    const { events } = await turn(model, { sessionId: start.sessionId, text: "Ma météo : ☀️ Super" });
    expect([...start.events, ...events].some((e) => e.type === "error")).toBe(false);
    expect(allText(model.requests[0])).toContain("Aucun souvenir pour l'instant");
  });
});

describe("maîtrise dans les tours du prof", () => {
  it("une réponse vérifiée met à jour la maîtrise ; une révision due revient au réchauffement", async () => {
    const child = await memoryChild();
    const yearId = child.schoolYear?.id ?? "";
    // Une addition réussie du premier coup il y a 10 jours : sa révision est due.
    const [ex] = await handle.db
      .insert(exercises)
      .values({ childId, schoolYearId: yearId, objectiveId: ADDITION, family: "calcul-pose", level: 1, seed: 1, statement: "12 + 5", answer: "17" })
      .returning();
    await handle.db.insert(attempts).values({
      exerciseId: ex?.id ?? "",
      childId,
      answer: "17",
      correct: true,
      attemptNumber: 1,
      channel: "pave",
      createdAt: new Date("2026-11-21T21:00:00Z"),
    });
    const start = await turn(fakeModel([]), { start: true });
    const model = fakeModel([[say("Salut !")]]);
    await turn(model, { sessionId: start.sessionId, text: "Ma météo : ☀️ Super" });
    const [row] = await handle.db.select().from(mastery).where(eq(mastery.childId, childId));
    expect(row).toMatchObject({ objectiveId: ADDITION, reps: 1, lastRating: 3, attempts: 1, successes: 1 });
    const context = allText(model.requests[0]);
    expect(context).toContain(`[${ADDITION}] Addition et soustraction posées (dernière pratique : samedi 21 novembre 2026, révision due depuis`);
    expect(context).toMatch(/Réchauffement[^\n]*\n- \[ma\.arithmetique\.operations-sur-des-nombres\.A\.4\.b\]/);
    // La séance a gardé l'événement de vérification pour la mémoire, sans la bonne réponse.
    const events = await handle.db.select().from(sessionEvents);
    expect(events.every((e) => !JSON.stringify(e.data ?? {}).includes('"17"'))).toBe(true);
  });
});

describe("suppression d'un profil par le parent", () => {
  /** Lignes de l'enfant, table par table : tout doit partir. */
  async function rowsOf(id: string): Promise<Record<string, number>> {
    const db = handle.db;
    return {
      children: (await db.select().from(children).where(eq(children.id, id))).length,
      schoolYears: (await db.select().from(schoolYears).where(eq(schoolYears.childId, id))).length,
      tutoringSessions: (await db.select().from(tutoringSessions).where(eq(tutoringSessions.childId, id))).length,
      // Un seul enfant a des séances : tous les événements sont les siens.
      sessionEvents: (await db.select().from(sessionEvents)).length,
      exercises: (await db.select().from(exercises).where(eq(exercises.childId, id))).length,
      attempts: (await db.select().from(attempts).where(eq(attempts.childId, id))).length,
      mastery: (await db.select().from(mastery).where(eq(mastery.childId, id))).length,
      exams: (await db.select().from(exams).where(eq(exams.childId, id))).length,
      parentAlerts: (await db.select().from(parentAlerts).where(eq(parentAlerts.childId, id))).length,
      schoolNotes: (await db.select().from(schoolNotes).where(eq(schoolNotes.childId, id))).length,
    };
  }

  async function childWithHistory() {
    // Une séance avec un exercice et une réponse, une note du parent (banque profil et année).
    const start = await turn(fakeModel([]), { start: true });
    const exercise = await turn(
      fakeModel([[say("Je te prépare un défi !"), call("proposer_exercice", { objectif: ADDITION, niveau: 1 })], [say("Combien ça fait ?")]]),
      { sessionId: start.sessionId, text: "Je veux faire des additions." },
    );
    const shown = exercise.events.find((e) => e.type === "tool" && e.event.kind === "exercice");
    if (shown?.type !== "tool" || shown.event.kind !== "exercice") throw new Error("exercice");
    await turn(fakeModel([[say("Presque !")]]), { sessionId: start.sessionId, answer: { exerciseId: shown.event.id, value: "1" } });
    await memory.addParentNote(await memoryChild(), SECRET.souvenir, NOW);
    // Une année d'avant (sa banque n'est plus préparée par ce processus) et un autre enfant.
    await handle.db.insert(schoolYears).values({ childId, grade: 3, label: "2025-2026", active: false });
    fake.banks.set(yearBankId(childId, "2025-2026"), {});
    fake.models.set(yearBankId(childId, "2025-2026"), new Map());
    fake.banks.set(`${childBankPrefix(childId)}vieille-banque`, {});
    await handle.db.insert(exams).values({ childId, subject: "mathematique", examDate: "2026-12-03", description: "Les fractions" });
    await handle.db.insert(parentAlerts).values({ childId, reason: "autre", summary: "Essai" });
    await handle.db.insert(schoolNotes).values({ childId, kind: "en_classe", subject: "mathematique", themeIds: ["fractions"] });
    const otherId = await createChild(handle.db, createChildSchema.parse({ ...CHILD_FORM, firstName: "Autre" }));
    fake.banks.set(profileBankId(otherId), {});
    return { sessionId: start.sessionId, otherId };
  }

  it("efface tout : la base en cascade et toutes ses banques de mémoire, rien d'un autre enfant", async () => {
    const { otherId } = await childWithHistory();
    const before = await rowsOf(childId);
    expect(Object.values(before).every((n) => n > 0)).toBe(true);
    expect(await deleteChildEverywhere(handle.db, childId, memory)).toEqual({ status: "supprime", banks: 4 });
    expect(Object.values(await rowsOf(childId)).every((n) => n === 0)).toBe(true);
    expect([...fake.banks.keys()].filter((id) => id.startsWith(childBankPrefix(childId)))).toEqual([]);
    expect(fake.deleted).toEqual(
      expect.arrayContaining([
        profileBankId(childId),
        yearBankId(childId, "2026-2027"),
        yearBankId(childId, "2025-2026"),
        `${childBankPrefix(childId)}vieille-banque`,
      ]),
    );
    // L'autre enfant garde son profil et sa mémoire.
    expect(await getChild(handle.db, otherId)).not.toBeNull();
    expect(fake.banks.has(profileBankId(otherId))).toBe(true);
    expect(await deleteChildEverywhere(handle.db, childId, memory)).toEqual({ status: "introuvable" });
  });

  it("mémoire injoignable : rien n'est supprimé, le parent pourra réessayer", async () => {
    await childWithHistory();
    fake.down = true;
    expect(await deleteChildEverywhere(handle.db, childId, memory)).toEqual({ status: "memoire_injoignable" });
    expect(await getChild(handle.db, childId)).not.toBeNull();
    fake.down = false;
    expect((await deleteChildEverywhere(handle.db, childId, memory)).status).toBe("supprime");
  });

  it("sans mémoire connectée (pas de HINDSIGHT_URL) : la base seulement", async () => {
    expect(await deleteChildEverywhere(handle.db, childId, null)).toEqual({ status: "supprime", banks: 0 });
    expect(await getChild(handle.db, childId)).toBeNull();
  });

  it("le prénom à écrire pour confirmer : sans majuscules ni accents, jamais vide", () => {
    expect(confirmsChildName(" zephirine ", SECRET.firstName)).toBe(true);
    expect(confirmsChildName("Zéphirine", SECRET.firstName)).toBe(true);
    expect(confirmsChildName("Zéphir", SECRET.firstName)).toBe(false);
    expect(confirmsChildName("", "")).toBe(false);
    expect(confirmsChildName(null, SECRET.firstName)).toBe(false);
    expect(confirmsChildName("d’arcy", "D'Arcy")).toBe(true);
  });
});
