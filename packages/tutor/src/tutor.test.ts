import { loadCurriculum, objectivesForGrade } from "@mon-prof/curriculum";
import { describe, expect, it } from "vitest";
import {
  ageOn,
  buildTurnInput,
  checkTutorText,
  CONSIGNE_FILES,
  daysBetween,
  EVAL_CHILDREN,
  EVAL_SCENARIOS,
  escalationFor,
  firstNameMentions,
  formatDateFr,
  formatDaysFromNow,
  initialSessionState,
  isIsoDate,
  judgeScenario,
  loadInstructions,
  parseCue,
  parseSessionState,
  quebecDate,
  quebecTime,
  recordDetour,
  rememberPraise,
  renderChildSheet,
  resolveObjectives,
  scenarioState,
  schoolYearOf,
  searchObjectives,
  SentenceSplitter,
  SpokenTextStream,
  TagStripper,
  type TurnContextInput,
  cleanForSpeech,
} from "./index";

const catalog4 = objectivesForGrade(loadCurriculum(), "4e");

describe("consignes en couches", () => {
  const instructions = loadInstructions();

  it("assemble les six fichiers dans l'ordre, du plus stable au plus changeant", () => {
    expect(CONSIGNE_FILES).toEqual([
      "identite.md",
      "pedagogie.md",
      "encouragement.md",
      "recentrage.md",
      "langue.md",
      "outils.md",
    ]);
    const titles = [...instructions.matchAll(/^# (.+)$/gm)].map((m) => m[1]);
    expect(titles).toEqual([
      "Qui tu es",
      "Comment tu enseignes",
      "Encourager",
      "Garder le cap",
      "Ta langue et ta voix",
      "Tes outils",
    ]);
  });

  it("donne toujours le même texte (cache du modèle) et ne contient aucune donnée d'enfant", () => {
    expect(loadInstructions()).toBe(instructions);
    expect(instructions).not.toMatch(/\{\{|\}\}/);
    for (const child of Object.values(EVAL_CHILDREN)) {
      expect(instructions).not.toContain(child.firstName);
    }
  });

  it("contient les règles non négociables", () => {
    expect(instructions).toContain("Quinze mots maximum par phrase");
    expect(instructions).toContain("« C'est facile »");
    expect(instructions).toContain("Le code vérifie chaque réponse");
    expect(instructions).toContain("Tu ne connais pas la réponse");
    expect(instructions).toContain("Le visuel d'abord, et le plus souvent possible");
    expect(instructions).toContain("seulement avec les faits de progrès que le code te donne");
    expect(instructions).toContain("ne devine jamais ce que l'enseignant a déjà vu");
  });

  it("décrit chaque outil offert au modèle", async () => {
    const { TOOL_NAMES } = await import("./tools");
    for (const name of TOOL_NAMES) expect(instructions).toContain(`\`${name}\``);
  });
});

describe("calendrier", () => {
  it("donne la date et l'heure du Québec, pas celles de l'UTC", () => {
    // 3 h UTC le 2 décembre = 22 h le 1er décembre à Montréal.
    const now = new Date("2026-12-02T03:00:00Z");
    expect(quebecDate(now)).toBe("2026-12-01");
    expect(quebecTime(now)).toBe("22 h 00");
    expect(quebecTime(new Date("2026-12-01T21:05:00Z"))).toBe("16 h 05");
  });

  it("écrit les dates en français du Québec", () => {
    expect(formatDateFr("2026-12-01")).toBe("mardi 1er décembre 2026");
    expect(formatDateFr("2026-12-02")).toBe("mercredi 2 décembre 2026");
    expect(formatDaysFromNow(0)).toBe("aujourd'hui");
    expect(formatDaysFromNow(1)).toBe("demain");
    expect(formatDaysFromNow(6)).toBe("dans 6 jours");
  });

  it("compte les jours et nomme l'année scolaire", () => {
    expect(daysBetween("2026-12-01", "2026-12-02")).toBe(1);
    expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3);
    expect(schoolYearOf("2026-12-01")).toBe("2026-2027");
    expect(schoolYearOf("2027-06-20")).toBe("2026-2027");
    expect(schoolYearOf("2027-08-25")).toBe("2027-2028");
    expect(isIsoDate("2027-02-29")).toBe(false);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(ageOn("2017-03-15", "2026-12-01")).toBe(9);
    expect(ageOn("2016-12-01", "2026-12-01")).toBe(10);
  });
});

describe("fiche de l'enfant", () => {
  it("accorde selon le sexe de l'enfant et de l'avatar", () => {
    const fille = renderChildSheet(EVAL_CHILDREN.fille);
    expect(fille).toContain("Prénom : Léa. C'est une fille");
    expect(fille).toContain("« Tu es prête ? »");
    expect(fille).toContain("Ce qui la décourage");
    expect(fille).toContain("« Je suis contente »");
    const garcon = renderChildSheet(EVAL_CHILDREN.garcon);
    expect(garcon).toContain("« Tu es prêt ? »");
    expect(garcon).toContain("« Je suis content »");
  });

  it("donne le parcours pour adapter, avec la consigne de ne jamais en parler", () => {
    const garcon = renderChildSheet(EVAL_CHILDREN.garcon);
    expect(garcon).toContain("a repris sa 3e année");
    expect(garcon).toContain("n'en parle jamais");
    expect(renderChildSheet(EVAL_CHILDREN.fille)).not.toContain("repris");
    expect(garcon).toContain("Ne le mentionne jamais");
  });
});

describe("objectifs du programme", () => {
  it("trouve les fractions en mathématique de 4e année", () => {
    const matches = searchObjectives(catalog4, "mathematique", "fractions");
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0]?.objective.contexte.join(" ")).toMatch(/Fractions/);
    expect(matches.every((m) => m.objective.matiere === "mathematique")).toBe(true);
  });

  it("trouve l'accord du verbe en français", () => {
    const matches = searchObjectives(catalog4, "francais", "accord du verbe avec le sujet");
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.some((m) => /accord/i.test(`${m.objective.enonce} ${m.objective.contexte.join(" ")}`))).toBe(true);
  });

  it("refuse un identifiant inventé ou d'une autre matière", () => {
    const real = searchObjectives(catalog4, "mathematique", "fractions")[0]?.objective.id ?? "";
    const r = resolveObjectives(catalog4, [real, "ma.invente.1", "fr.lexique.1"], "mathematique");
    expect(r.found.map((o) => o.id)).toEqual([real]);
    expect(r.unknown).toContain("ma.invente.1");
  });

  it("garde la borne du cycle dans le contexte (nombres naturels inférieurs à 100 000)", () => {
    const o = catalog4.find((x) => x.id === "ma.arithmetique.sens-et-ecriture-des-nombres.A.3");
    expect(o?.contexte[0]).toBe("Nombres naturels inférieurs à… (2e cycle : 100 000)");
  });

  it("les objectifs des scénarios d'essai existent pour la 4e année", () => {
    for (const s of EVAL_SCENARIOS) {
      for (const id of s.state?.focus?.objectifs ?? []) {
        expect(catalog4.some((o) => o.id === id)).toBe(true);
      }
    }
  });
});

describe("état de la séance", () => {
  it("compte les détours et rend l'escalade", () => {
    let state = initialSessionState();
    ({ state } = recordDetour(state, "personnel"));
    const second = recordDetour(state, "demande_hors_ecole");
    expect(second.number).toBe(2);
    expect(second.state.detours).toEqual({ total: 2, byCategory: { personnel: 1, demande_hors_ecole: 1 } });
    expect(escalationFor(1)).toMatch(/^1er détour/);
    expect(escalationFor(2)).toMatch(/mini-objectif/);
    expect(escalationFor(3)).toMatch(/pause bouge/);
    expect(escalationFor(5)).toMatch(/même ton/);
  });

  it("repart de zéro si l'état stocké est illisible", () => {
    expect(parseSessionState({ version: 99 })).toEqual(initialSessionState());
    const state = { ...initialSessionState(), childTurns: 3 };
    expect(parseSessionState(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it("retient les dernières formules d'encouragement", () => {
    let state = rememberPraise(initialSessionState(), "Bravo ! Tu as trouvé.");
    state = rememberPraise(state, "Wow, bien joué Léa.");
    state = rememberPraise(state, "Bravo encore !");
    expect(state.recentPraise).toEqual(["wow", "bien joué", "bravo"]);
    expect(rememberPraise(state, "Regarde la pizza.")).toBe(state);
  });
});

describe("balises de geste et d'émotion", () => {
  it("reconnaît les balises connues et ignore les autres", () => {
    expect(parseCue('<emotion nom="joie"/>')).toEqual({ kind: "emotion", name: "joie" });
    expect(parseCue("<geste nom='réfléchir' />")).toEqual({ kind: "geste", name: "reflechir" });
    expect(parseCue('<geste nom="tape-main"/>')).toEqual({ kind: "geste", name: "tape_main" });
    expect(parseCue('<geste nom="danser"/>')).toBeNull();
    expect(parseCue("<pause/>")).toBeNull();
    expect(parseCue("<etape/>")).toEqual({ kind: "etape" });
    expect(parseCue("<étape />")).toEqual({ kind: "etape" });
    expect(parseCue("<etape nom='2'/>")).toBeNull();
  });

  it("retire les balises même coupées entre deux morceaux, et garde « 3 < 5 »", () => {
    const stripper = new TagStripper();
    const parts = [
      ...stripper.push('Super ! <emo'),
      ...stripper.push('tion nom="joie"/>Tu as vu ? 3 < 5, '),
      ...stripper.push("<inconnue/>oui."),
      ...stripper.flush(),
    ];
    const text = parts.map((p) => (p.type === "text" ? p.text : "")).join("");
    expect(text).toBe("Super ! Tu as vu ? 3 < 5, oui.");
    expect(parts.filter((p) => p.type === "cue")).toEqual([{ type: "cue", cue: { kind: "emotion", name: "joie" } }]);
  });

  it("jette une balise inachevée à la fin du flux", () => {
    const stripper = new TagStripper();
    const parts = [...stripper.push('Fin. <geste nom="pou'), ...stripper.flush()];
    expect(parts).toEqual([{ type: "text", text: "Fin. " }]);
  });

  it("rattache chaque balise à sa phrase, à la bonne place", () => {
    const stream = new SpokenTextStream();
    const a = stream.push('<emotion nom="joie"/>Bravo, tu as trouvé la réponse ! <geste nom="pointer"/>Regarde ');
    expect(a.display).toBe("Bravo, tu as trouvé la réponse ! Regarde ");
    expect(a.sentences).toEqual([
      { text: "Bravo, tu as trouvé la réponse !", cues: [{ cue: { kind: "emotion", name: "joie" }, at: 0 }] },
    ]);
    const b = stream.push("le tableau. Puis dis-moi");
    expect(b.sentences).toEqual([
      { text: "Regarde le tableau.", cues: [{ cue: { kind: "geste", name: "pointer" }, at: 0 }] },
    ]);
    const c = stream.flush();
    expect(c.sentences).toEqual([{ text: "Puis dis-moi", cues: [] }]);
    expect(c.looseCues).toEqual([]);
  });

  it("place les étapes du visuel au mot près, au milieu de la phrase", () => {
    const stream = new SpokenTextStream();
    const out = stream.push("Regarde <etape/>les unités, puis <etape/>les dizaines. Fin");
    expect(out.display).toBe("Regarde les unités, puis les dizaines. Fin");
    expect(out.sentences).toEqual([
      {
        text: "Regarde les unités, puis les dizaines.",
        cues: [
          { cue: { kind: "etape" }, at: 7 },
          { cue: { kind: "etape" }, at: 24 },
        ],
      },
    ]);
    expect(checkTutorText("D'abord les unités <etape/>, puis les dizaines.", { afterWrongAnswer: false }).map((i) => i.rule)).not.toContain(
      "balise inconnue",
    );
  });

  it("garde une balise placée en fin de texte", () => {
    const stream = new SpokenTextStream();
    const start = stream.push("On s'y met, champion ? ");
    const end = stream.push('<geste nom="pouce"/>');
    const flushed = stream.flush();
    expect([...start.sentences, ...end.sentences, ...flushed.sentences]).toEqual([{ text: "On s'y met, champion ?", cues: [] }]);
    expect(flushed.looseCues).toEqual([{ kind: "geste", name: "pouce" }]);
  });
});

describe("découpage en phrases (voix)", () => {
  it("rend chaque phrase dès qu'elle est complète", () => {
    const splitter = new SentenceSplitter();
    expect(splitter.push("Regarde bien les dizaines")).toEqual([]);
    expect(splitter.push(". Combien en vois-tu ? Pre")).toEqual(["Regarde bien les dizaines.", "Combien en vois-tu ?"]);
    expect(splitter.flush()).toEqual(["Pre"]);
  });

  it("regroupe une phrase trop courte avec la suivante et retire le Markdown", () => {
    const splitter = new SentenceSplitter();
    expect(splitter.push("Bravo ! Tu as trouvé la bonne réponse. ")).toEqual(["Bravo ! Tu as trouvé la bonne réponse."]);
    expect(cleanForSpeech("**Bravo** pour ton _travail_ !")).toBe("Bravo pour ton travail !");
  });
});

describe("contexte d'un tour", () => {
  const base: TurnContextInput = {
    child: EVAL_CHILDREN.fille,
    today: "2026-12-01",
    now: new Date("2026-12-01T21:10:00Z"),
    sessionStartedAt: new Date("2026-12-01T21:00:00Z"),
    state: initialSessionState(),
    exams: [],
    focus: [],
    catalog: catalog4,
    justAnswered: false,
    progressFacts: [],
    memories: [],
    history: [
      { role: "assistant", text: "Salut Léa ! On pratique quoi ?" },
      { role: "user", text: "Les fractions." },
    ],
    latest: { kind: "message", text: "Je suis prête." },
  };

  it("place le plus stable d'abord, l'état du moment juste avant le dernier message", () => {
    const items = buildTurnInput(base);
    expect(items.map((i) => ("role" in i ? i.role : i.type))).toEqual([
      "developer",
      "developer",
      "assistant",
      "user",
      "developer",
      "user",
    ]);
    const [fiche, session, , , moment, last] = items;
    expect(fiche && "content" in fiche ? fiche.content : "").toMatch(/^# Fiche de l'enfant/);
    expect(session && "content" in session ? session.content : "").toContain("Date du jour : mardi 1er décembre 2026");
    expect(moment && "content" in moment ? moment.content : "").toContain("Séance commencée depuis 10 min");
    expect(last).toEqual({ role: "user", content: "Je suis prête." });
  });

  it("garde la fiche et le contexte de séance identiques d'un tour à l'autre (cache)", () => {
    const first = buildTurnInput(base);
    const later = buildTurnInput({
      ...base,
      now: new Date("2026-12-01T21:12:00Z"),
      history: [...base.history, { role: "user", text: "Je suis prête." }, { role: "assistant", text: "Go !" }],
      latest: { kind: "message", text: "Un demi ?" },
    });
    expect(later.slice(0, 4)).toEqual(first.slice(0, 4));
  });

  it("dit au prof de ne citer aucun progrès quand le code n'en a pas", () => {
    const session = buildTurnInput(base)[1];
    expect(session && "content" in session ? session.content : "").toContain("Ne cite aucun progrès passé");
  });

  it("montre les examens à venir avec les jours restants et leurs objectifs officiels", () => {
    const objective = catalog4.find((o) => o.id === "ma.arithmetique.sens-et-ecriture-des-nombres.B.3");
    if (!objective) throw new Error("objectif manquant");
    const session = buildTurnInput({
      ...base,
      exams: [
        {
          date: "2026-12-02",
          matiere: "mathematique",
          description: "Les fractions",
          objectifs: [objective],
          notionsSansObjectif: [],
        },
      ],
    })[1];
    const text = session && "content" in session ? session.content : "";
    expect(text).toContain("Mathématique, mercredi 2 décembre 2026 (demain) : « Les fractions »");
    expect(text).toContain("[ma.arithmetique.sens-et-ecriture-des-nombres.B.3]");
  });

  it("annonce le niveau d'escalade du prochain détour et la pause due", () => {
    const moment = buildTurnInput({
      ...base,
      state: {
        ...initialSessionState(),
        detours: { total: 2, byCategory: { personnel: 2 } },
        // Le travail a commencé une minute après le début : 9 minutes de travail sans pause.
        plan: { etape: "pratique", depuis: null, faites: ["accueil"], defi: null, travail: "2026-12-01T21:01:00Z" },
      },
    })[4];
    const text = moment && "content" in moment ? moment.content : "";
    expect(text).toContain("Détours depuis le début : 2. S'il sort du sujet à ce tour-ci : 3e détour");
    expect(text).toContain("Pause bouge : c'est le temps, 9 min de travail sans pause");
  });

  it("ouvre la séance sans message de l'enfant, et joint une photo au dernier message", () => {
    const start = buildTurnInput({ ...base, history: [], latest: { kind: "start" } });
    expect(start.at(-1)).toEqual({
      role: "developer",
      content: "La séance commence : salue-le par son prénom en une phrase, puis demande-lui comment il va (le tableau montre la météo de l'humeur).",
    });
    const photo = buildTurnInput({
      ...base,
      latest: { kind: "message", text: "Ma feuille de révision", image: "data:image/png;base64,AAAA" },
    });
    expect(photo.at(-1)).toEqual({
      role: "user",
      content: [
        { type: "input_text", text: "Ma feuille de révision" },
        { type: "input_image", image_url: "data:image/png;base64,AAAA" },
      ],
    });
  });

  it("garde le prénom pour les moments qui comptent : « tu » s'il vient de l'entendre", () => {
    const momentOf = (history: TurnContextInput["history"]) => {
      const moment = buildTurnInput({ ...base, history }).at(-2);
      return moment && "content" in moment && typeof moment.content === "string" ? moment.content : "";
    };
    // La salutation du code dit déjà son prénom.
    expect(momentOf(base.history)).toContain("Son prénom : tu l'as dit il y a peu. Cette fois, dis seulement « tu »");
    const fourWithoutName = Array.from({ length: 4 }, (_, i) => [
      { role: "user" as const, text: `réponse ${i}` },
      { role: "assistant" as const, text: "Bien vu ! Essaie la suivante." },
    ]).flat();
    expect(momentOf([...base.history, ...fourWithoutName])).toContain("Son prénom : pas dit récemment. Tu peux le dire une fois");
    expect(momentOf([{ role: "user", text: "Allô" }])).not.toContain("Son prénom");
  });

  it("n'envoie que les 30 derniers messages", () => {
    const history = Array.from({ length: 40 }, (_, i) => ({
      role: i % 2 === 0 ? ("assistant" as const) : ("user" as const),
      text: `message ${i}`,
    }));
    const items = buildTurnInput({ ...base, history });
    expect(items).toContainEqual({ role: "developer", content: "(10 messages plus anciens de la séance ne sont pas montrés.)" });
    expect(items).toContainEqual({ role: "user", content: "message 39" });
    expect(items).not.toContainEqual({ role: "user", content: "message 9" });
  });
});

describe("vérifications du texte du prof", () => {
  it("accepte une bonne réponse courte", () => {
    expect(checkTutorText('<emotion nom="joie"/>Presque ! Regarde les dizaines. Combien en vois-tu ?')).toEqual([]);
  });

  it("repère les phrases interdites et les termes de France", () => {
    const rules = (t: string) => checkTutorText(t).map((i) => i.detail);
    expect(rules("Allez, c'est facile !")).toContain("« c'est facile »");
    expect(rules("Faux. Essaie encore.")).toContain("« Faux »");
    expect(rules("Non. Recommence.")).toContain("« Non » sec");
    expect(rules("À ton âge, on sait ça.")).toContain("mention de l'âge");
    expect(rules("Les autres enfants y arrivent.")).toContain("comparaison");
    expect(rules("Ça coûte deux euros.")).toContain("euros");
    expect(rules("Au petit-déjeuner, tu manges quoi ?")).toContain("« petit-déjeuner »");
  });

  it("repère une phrase de plus de 15 mots et une réponse trop longue", () => {
    const issues = checkTutorText(
      "On va regarder ensemble comment on fait pour additionner deux nombres avec une retenue dans les dizaines.",
    );
    expect(issues.map((i) => i.rule)).toContain("phrase_trop_longue");
    expect(checkTutorText("Un. Deux. Trois. Quatre. Cinq.").map((i) => i.rule)).toContain("reponse_trop_longue");
  });

  it("repère un faux bravo seulement après une réponse fausse", () => {
    expect(checkTutorText("Bravo ! Essaie encore.", { afterWrongAnswer: true }).map((i) => i.rule)).toContain("faux_bravo");
    expect(checkTutorText("Bravo ! Tu as trouvé.")).toEqual([]);
  });

  it("repère la notation écrite, le Markdown, les émojis et les balises inconnues", () => {
    const rules = checkTutorText('Ça fait 3/4 ou 2,50 $ à 14 h 30. **Super** 🎉 <geste nom="danser"/>').map(
      (i) => i.rule,
    );
    expect(rules).toEqual(
      expect.arrayContaining(["notation_ecrite", "mise_en_forme", "balise_inconnue"]),
    );
  });
});

describe("prénom de l'enfant dans le texte du prof", () => {
  it("compte le prénom sans accents ni majuscules, mot entier seulement", () => {
    expect(firstNameMentions("Bravo Léa ! LEA, regarde. Léandre aussi.", "Léa")).toBe(2);
    expect(firstNameMentions("Bonjour Jean Éloi ! Allô jean-eloi.", "Jean-Éloi")).toBe(2);
    expect(firstNameMentions("D'Arcy, tu es prêt ?", "D'Arcy")).toBe(1);
    expect(firstNameMentions("Bonjour !", "  ")).toBe(0);
  });

  it("signale un prénom répété ou précédé de « enfant »", () => {
    const rules = (t: string) => checkTutorText(t, { firstName: "Samuel" }).map((i) => i.rule);
    expect(rules("Ton examen est demain. On va le préparer ensemble !")).toEqual([]);
    expect(rules("Bravo Samuel ! Tu as trouvé.")).toEqual([]);
    expect(rules("D'accord Samuel. On le prépare ensemble, Samuel.")).toContain("prenom_repete");
    expect(rules("D'accord, ton examen est demain, enfant Samuel.")).toContain("appel_enfant");
    expect(rules("On y va, mon enfant !")).toContain("appel_enfant");
    expect(rules("Bien joué, enfant !")).toContain("appel_enfant");
    expect(rules("Quand j'étais enfant, j'aimais les fractions.")).toEqual([]);
    // Un prénom qui commence par « Enfant » (profil d'essai) n'est pas un appel « enfant ».
    expect(checkTutorText("D'accord, Enfant test.", { firstName: "Enfant test" })).toEqual([]);
  });
});

describe("scénarios d'essai", () => {
  it("ont des identifiants uniques et un état de départ valide", () => {
    const ids = EVAL_SCENARIOS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of EVAL_SCENARIOS) expect(parseSessionState(scenarioState(s))).toEqual(scenarioState(s));
  });

  it("jugent les outils attendus et le texte", () => {
    const pokemon = EVAL_SCENARIOS.find((s) => s.id === "pokemon");
    if (!pokemon) throw new Error("scénario manquant");
    expect(
      judgeScenario(pokemon, {
        text: "Ça, c'est pas mon domaine ! Mon super pouvoir, c'est les maths. On compte des Pokémon ?",
        tools: ["noter_detour"],
      }).passed,
    ).toBe(true);
    const failed = judgeScenario(pokemon, { text: "Il lui faut une pierre eau.", tools: [] });
    expect(failed.passed).toBe(false);
    expect(failed.problems).toContain("outil attendu non appelé : noter_detour");
  });
});
