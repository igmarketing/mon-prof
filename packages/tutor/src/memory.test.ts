import { describe, expect, it } from "vitest";
import { initialPlan, moveToStep } from "./plan";
import { buildTurnInput } from "./context";
import {
  DIGEST_MAX_CHARS,
  MENTAL_MODELS,
  parentNoteDigest,
  parseSessionMemory,
  profileBankId,
  renderMemories,
  sessionDigest,
  withNotionMemories,
  yearBankId,
  yearSeedDigest,
} from "./memory";
import { initialSessionState } from "./state";
import { executeTool, type TutorStore } from "./tools";

const CHILD = "7f3a0000-0000-4000-8000-000000000001";

describe("banques de la mémoire", () => {
  it("identifiants opaques : jamais le prénom, une banque par année", () => {
    expect(profileBankId(CHILD)).toBe(`enfant-${CHILD}-profil`);
    expect(yearBankId(CHILD, "2026-2027")).toBe(`enfant-${CHILD}-2026-2027`);
    expect(() => yearBankId(CHILD, "2026")).toThrow();
    expect(profileBankId(CHILD)).toMatch(/^[a-z0-9-]+$/);
  });

  it("les modèles mentaux de docs/memoire.md, avec des identifiants valides pour Hindsight", () => {
    expect(MENTAL_MODELS.profil).toHaveLength(5);
    expect(MENTAL_MODELS.annee).toHaveLength(3);
    for (const m of [...MENTAL_MODELS.profil, ...MENTAL_MODELS.annee]) expect(m.id).toMatch(/^[a-z0-9-]+$/);
  });
});

describe("ce que le prof lit", () => {
  it("sans souvenir : la consigne de ne pas faire semblant", () => {
    expect(renderMemories([]).join("\n")).toContain("Ne fais pas semblant de te souvenir");
    expect(renderMemories([{ banque: "profil", titre: "Vide", texte: "  " }]).join("\n")).toContain("Aucun souvenir");
  });

  it("avec souvenirs : par banque, coupés s'ils sont longs, et jamais une source de progrès", () => {
    const lines = renderMemories([
      { banque: "annee", titre: "Mathématique : forces et difficultés", texte: "Oublie la retenue." },
      { banque: "profil", titre: "Ce dont il aime parler", texte: `Les dinosaures. ${"x".repeat(2000)}` },
    ]).join("\n");
    expect(lines.indexOf("Qui est l'enfant :")).toBeLessThan(lines.indexOf("Cette année à l'école :"));
    expect(lines).toContain("- Ce dont il aime parler : Les dinosaures.");
    expect(lines).toContain("…");
    expect(lines).toContain("jamais d'ici");
  });

  it("la mémoire entre dans le contexte du prof", () => {
    const input = buildTurnInput({
      child: {
        firstName: "Léa",
        sex: "female",
        ageYears: 9,
        grade: "4e",
        tutorName: "Mélodie",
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
      today: "2026-12-01",
      now: new Date("2026-12-01T21:00:00Z"),
      sessionStartedAt: new Date("2026-12-01T21:00:00Z"),
      state: initialSessionState(),
      exams: [],
      focus: [],
      catalog: [],
      justAnswered: false,
      progressFacts: [],
      revisions: [{ objectif: "ma.x", titre: "Tables", card: { due: new Date("2026-11-28T12:00:00Z"), lastReviewDay: "2026-11-20" } }],
      memories: [{ banque: "profil", titre: "Ce dont il aime parler", texte: "Son chat Moustache." }],
      history: [],
      latest: { kind: "start" },
    });
    const context = input.map((i) => ("content" in i && typeof i.content === "string" ? i.content : "")).join("\n");
    expect(context).toContain("Son chat Moustache.");
    expect(context).toContain("[ma.x] Tables");
    expect(context).toContain("révision due depuis 3 jours");
  });
});

describe("mémoire de la séance", () => {
  it("se lit avec Zod : illisible = rien", () => {
    expect(parseSessionMemory(null)).toBeNull();
    expect(parseSessionMemory({ notes: "x" })).toBeNull();
    expect(parseSessionMemory({ notes: [], notions: [] })).toEqual({ notes: [], notions: [] });
  });

  it("les souvenirs d'une notion s'ajoutent sans doublon, et la notion n'est cherchée qu'une fois", () => {
    const start = { notes: [{ banque: "profil" as const, titre: "Rituels", texte: "Tape dans la main." }], notions: [] };
    const next = withNotionMemories(start, ["ma.x"], "Fractions", ["Confond numérateur et dénominateur.", "Tape dans la main.", "", "A", "B", "C"]);
    expect(next.notes).toHaveLength(4);
    expect(next.notes[1]).toEqual({ banque: "annee", titre: "Souvenir sur « Fractions »", texte: "Confond numérateur et dénominateur." });
    expect(next.notions).toEqual(["ma.x"]);
    expect(withNotionMemories(next, ["ma.x"], "Fractions", []).notions).toEqual(["ma.x"]);
  });
});

describe("ce que la mémoire reçoit", () => {
  const base = {
    prenom: "Léa",
    fille: true,
    niveau: "4e année",
    tutorName: "Mélodie",
    startedAt: new Date("2026-12-01T21:00:00Z"),
    lastActivityAt: new Date("2026-12-01T21:22:00Z"),
    humeur: "nuage" as const,
    plan: (() => {
      const moved = moveToStep(initialPlan(), "notion", new Date("2026-12-01T21:05:00Z"));
      return moved.ok ? moved.plan : initialPlan();
    })(),
    parNotion: [{ titre: "Fractions", reponses: 4, justes: 3 }],
  };

  it("un résumé calculé par le code, puis la conversation où chacun est nommé", () => {
    const text = sessionDigest({
      ...base,
      log: [
        { kind: "prof", text: "Salut Léa !" },
        { kind: "enfant", text: "Salut ! Mon chat s'appelle Moustache." },
        { kind: "exercice", consigne: "Colorie 3 parts.", enonce: "3/8" },
        { kind: "verification", juste: false, remarque: "la partie qui reste" },
        { kind: "observation", text: "Aime parler de son chat." },
        { kind: "visuel", description: "un cercle en 8 parts" },
        { kind: "pause_bouge" },
        { kind: "detour" },
      ],
    });
    expect(text).toContain("Séance de tutorat du mardi 1er décembre 2026, de 16 h 00 à 16 h 22 (environ 22 minutes).");
    expect(text).toContain("Élève : Léa (une fille, 4e année). Prof : Mélodie, le prof virtuel.");
    expect(text).toContain("Météo de l'humeur choisie au début : correct.");
    expect(text).toContain("- Fractions : 3 justes sur 4.");
    expect(text).toContain("Prof : Salut Léa !");
    expect(text).toContain("Élève : Salut ! Mon chat s'appelle Moustache.");
    expect(text).toContain("[Vérification du code : pas encore juste (la partie qui reste)]");
    expect(text).toContain("[Note du prof pour la mémoire : Aime parler de son chat.]");
  });

  it("une très longue séance garde le début et la fin", () => {
    const log = Array.from({ length: 2000 }, (_, i) => ({ kind: "enfant" as const, text: `message numéro ${i} ${"bla ".repeat(5)}` }));
    const text = sessionDigest({ ...base, log });
    expect(text.length).toBeLessThanOrEqual(DIGEST_MAX_CHARS);
    expect(text).toContain("message numéro 0 ");
    expect(text).toContain("message numéro 1999 ");
    expect(text).toContain("[…]");
  });

  it("note du parent et début d'une nouvelle année", () => {
    expect(parentNoteDigest("  Journée   difficile. ", new Date("2026-12-01T21:00:00Z"))).toBe(
      "Note du parent, le mardi 1er décembre 2026 : Journée difficile.",
    );
    expect(yearSeedDigest({ label: "2025-2026", niveau: "3e année" }, [])).toBeNull();
    expect(yearSeedDigest({ label: "2025-2026", niveau: "3e année" }, [{ titre: "Fractions", niveau: "En apprentissage" }])).toContain(
      "- Fractions : en apprentissage.",
    );
  });
});

describe("outil rappeler_memoire", () => {
  const store: TutorStore = {
    saveExercise: async () => "x",
    saveAlert: async () => undefined,
    saveObservation: async () => undefined,
    saveExam: async () => undefined,
  };
  const env = (memoire: { rappeler(question: string): Promise<string[]> } | null) => ({
    catalog: [],
    today: "2026-12-01",
    now: new Date("2026-12-01T21:00:00Z"),
    store,
    child: { prenom: "Léa", fille: true },
    newSeed: () => 1,
    memoire,
  });

  it("rend les souvenirs trouvés et rappelle le prof", async () => {
    const result = await executeTool("rappeler_memoire", JSON.stringify({ question: "son chat" }), initialSessionState(), env({ rappeler: async () => ["Son chat s'appelle Moustache."] }));
    expect(result).toMatchObject({ ok: true, needsFollowUp: true, event: { kind: "memoire", trouves: 1 }, output: { souvenirs: ["Son chat s'appelle Moustache."] } });
  });

  it("sans mémoire, ou si elle ne répond pas : rien, et la consigne de ne pas inventer", async () => {
    const none = await executeTool("rappeler_memoire", JSON.stringify({ question: "son chat" }), initialSessionState(), env(null));
    expect(none.output).toMatchObject({ souvenirs: [] });
    expect(String(none.output.note)).toContain("n'en invente pas");
    const broken = await executeTool("rappeler_memoire", JSON.stringify({ question: "son chat" }), initialSessionState(), env({ rappeler: async () => Promise.reject(new Error("down")) }));
    expect(broken).toMatchObject({ ok: true, output: { souvenirs: [] } });
  });

  it("refuse une question trop courte", async () => {
    const result = await executeTool("rappeler_memoire", JSON.stringify({ question: "x" }), initialSessionState(), env(null));
    expect(result.ok).toBe(false);
  });
});
