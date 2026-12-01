import { frenchDataForGrade, loadCurriculum } from "@mon-prof/curriculum";
import { describe, expect, it } from "vitest";
import {
  checkAnswer,
  checkExercise,
  FRENCH_FAMILIES,
  type FrenchBank,
  frenchFamilyReady,
  generateExercise,
  type Level,
  pluralOf,
  soundKey,
  spellingRemark,
} from "./index";

const curriculum = loadCurriculum();
const BANKS = { "3e": frenchDataForGrade(curriculum, "3e"), "4e": frenchDataForGrade(curriculum, "4e") } as const;
const LEVELS: Level[] = [1, 2, 3];
const CM = "fr.grammaire-phrase.classes-de-mots.";
const AC = "fr.grammaire-phrase.accords.";
const SO = "fr.code-graphique.systeme-orthographique.";

function noun(mot: string, genre: "masculin" | "féminin", ro?: true) {
  return { mot, classe: "nom", genre, nombre: "singulier" as const, ...(ro ? { ro } : {}) };
}

describe("réponses écrites", () => {
  it("accepte la bonne graphie, sans tenir compte des majuscules ni de l'apostrophe", () => {
    const expected = { kind: "mot" as const, attendus: ["boîte", "boite"] };
    expect(checkAnswer(expected, "Boîte").statut).toBe("juste");
    expect(checkAnswer(expected, " boite ").statut).toBe("juste");
    expect(checkAnswer({ kind: "mot", attendus: ["aujourd’hui"] }, "aujourd'hui").statut).toBe("juste");
    expect(checkAnswer(expected, "").statut).toBe("illisible");
  });

  it("dit précisément ce qui manque dans un mot presque juste", () => {
    expect(spellingRemark("chateau", "château")).toBe("il manque juste un accent");
    expect(spellingRemark("élève", "élevé")).toBe("un accent n'est pas le bon ou pas à la bonne place");
    expect(spellingRemark("balon", "ballon")).toBe("il manque une lettre double");
    expect(spellingRemark("rapidde", "rapide")).toBe("une lettre est doublée en trop");
    expect(spellingRemark("chein", "chien")).toBe("deux lettres sont inversées");
    expect(spellingRemark("chen", "chien")).toBe("il manque une lettre");
    expect(spellingRemark("chiens", "chien")).toBe("il y a une lettre en trop");
    expect(spellingRemark("chiun", "chien")).toBe("une lettre n'est pas la bonne");
    expect(spellingRemark("éléphant", "chien")).toBeNull();
    expect(checkAnswer({ kind: "mot", attendus: ["château"] }, "chateau")).toMatchObject({ statut: "faux", remarque: "il manque juste un accent" });
  });

  it("comprend un choix dit dans une phrase", () => {
    const classes = { kind: "choix" as const, options: ["Nom", "Adjectif", "Verbe"], correct: 1 };
    expect(checkAnswer(classes, "c'est un adjectif").statut).toBe("juste");
    expect(checkAnswer(classes, "un verbe").statut).toBe("faux");
    const genre = { kind: "choix" as const, options: ["un", "une"], correct: 1 };
    expect(checkAnswer(genre, "je dirais une").statut).toBe("juste");
    expect(checkAnswer(genre, "un").statut).toBe("faux");
  });
});

describe("règles du pluriel du programme", () => {
  it("applique la règle générale et les règles particulières", () => {
    expect(pluralOf("chaise")).toMatchObject({ forme: "chaises", regle: "general" });
    expect(pluralOf("prix")).toMatchObject({ forme: "prix", regle: "sxz", finale: [3, 4] });
    expect(pluralOf("bureau")).toMatchObject({ forme: "bureaux", regle: "x", finale: [3, 6] });
    expect(pluralOf("tuyau")).toMatchObject({ forme: "tuyaux", regle: "x" });
    expect(pluralOf("neveu")).toMatchObject({ forme: "neveux", regle: "x" });
    expect(pluralOf("journal")).toMatchObject({ forme: "journaux", regle: "al", finale: [5, 7] });
  });

  it("écarte les mots dont le pluriel demande une exception", () => {
    for (const w of ["bleu", "pneu", "festival", "bal", "clou", "bijou", "travail", "œil", "ciel", "rendez-vous"]) expect(pluralOf(w), w).toBeNull();
  });
});

describe("clé de son (dictée)", () => {
  it("rapproche les mots qui se disent pareil", () => {
    expect(soundKey("fin")).toBe(soundKey("faim"));
    expect(soundKey("cour")).toBe(soundKey("cours"));
    expect(soundKey("cours")).toBe(soundKey("court"));
    expect(soundKey("chat")).not.toBe(soundKey("chien"));
  });
});

describe("familles de français", () => {
  it("donnent des exercices justes pour chaque objectif, chaque niveau, en 3e et en 4e", () => {
    for (const [grade, bank] of Object.entries(BANKS)) {
      for (const family of FRENCH_FAMILIES) {
        expect(frenchFamilyReady(family, bank), `${family.id} ${grade}`).toBe(true);
        for (const objectif of family.objectifs) {
          for (const niveau of LEVELS) {
            for (let graine = 1; graine <= 60; graine++) {
              const label = `${family.id} ${objectif} ${grade} niveau ${niveau} graine ${graine}`;
              const ex = generateExercise({ objectif, niveau, graine, francais: bank });
              if (ex === null) throw new Error(label);
              expect(checkExercise(ex, ex.reponseTexte).statut, label).toBe("juste");
              for (const k of ex.erreursConnues) {
                expect(checkExercise(ex, k.texte ?? "").statut, `${label} : ${k.texte}`).toBe("faux");
              }
              expect(ex.consigne.split(/\s+/).length, label).toBeLessThanOrEqual(15);
              if (ex.saisie === "texte") expect(ex.reponse.kind, label).toBe("mot");
              if (ex.saisie === "choix") expect(ex.reponse.kind, label).toBe("choix");
            }
          }
        }
      }
    }
  });

  it("ne donnent rien sans les données validées de l'année", () => {
    for (const family of FRENCH_FAMILIES) {
      expect(frenchFamilyReady(family, null)).toBe(false);
      expect(generateExercise({ objectif: family.objectifs[0] ?? "", niveau: 1, graine: 1 })).toBeNull();
    }
    expect(frenchFamilyReady(FRENCH_FAMILIES.find((f) => f.id === "conjugaison") ?? FRENCH_FAMILIES[0]!, { mots: BANKS["3e"].mots, verbes: [] })).toBe(
      false,
    );
  });

  it("classent chaque mot dans sa seule classe de la liste", () => {
    const bank = BANKS["4e"];
    for (let graine = 1; graine <= 200; graine++) {
      const ex = generateExercise({ objectif: `${CM}1.7.1`, niveau: 2, graine, francais: bank });
      if (ex?.reponse.kind !== "choix") throw new Error("choix attendu");
      const classes = new Set(bank.mots.filter((m) => m.mot === ex.enonce).map((m) => m.classe));
      expect([...classes]).toEqual([ex.reponse.options[ex.reponse.correct]?.toLocaleLowerCase("fr-CA")]);
    }
  });

  it("demandent le genre que donne la liste", () => {
    const bank = BANKS["3e"];
    for (let graine = 1; graine <= 200; graine++) {
      const ex = generateExercise({ objectif: `${CM}1.2.4`, niveau: 2, graine, francais: bank });
      if (ex?.reponse.kind !== "choix") throw new Error("choix attendu");
      const word = ex.enonce.replace("___ ", "");
      const genre = bank.mots.find((m) => m.mot === word && m.classe === "nom")?.genre;
      expect(ex.reponse.options[ex.reponse.correct]).toBe(genre === "masculin" ? "un" : "une");
    }
  });

  it("dictée : le mot n'est jamais écrit à l'écran, les deux graphies sont acceptées", () => {
    const bank: FrenchBank = { mots: [noun("boîte", "féminin"), noun("boite", "féminin", true)], verbes: [] };
    for (let graine = 1; graine <= 20; graine++) {
      const ex = generateExercise({ objectif: `${SO}1.2`, niveau: 1, graine, francais: bank });
      if (ex === null) throw new Error("dictée absente");
      expect(ex.aDire).toMatch(/^une bo[iî]te$/);
      expect(`${ex.consigne} ${ex.enonce}`).not.toMatch(/bo[iî]te/);
      for (const answer of ["boîte", "boite", "une boîte", "une boite"]) expect(checkExercise(ex, answer).statut).toBe("juste");
      expect(checkExercise(ex, "boitte").statut).toBe("faux");
    }
    for (let graine = 1; graine <= 200; graine++) {
      const ex = generateExercise({ objectif: `${SO}1.2`, niveau: (1 + (graine % 3)) as Level, graine, francais: BANKS["4e"] });
      const cases = ex?.visuel?.type === "mot_a_trous" ? ex.visuel.cases.filter((c) => c !== null).join("") : "";
      const shown = `${ex?.consigne} ${ex?.enonce} ${cases}`;
      const word = ex?.reponse.kind === "mot" ? (ex.reponse.attendus[0] ?? "") : "";
      expect(new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, "u").test(shown), word).toBe(false);
    }
  });

  it("dictée : écarte les mots qui se disent comme un autre mot de la liste", () => {
    const bank: FrenchBank = { mots: [noun("fin", "féminin"), noun("faim", "féminin"), noun("chat", "masculin")], verbes: [] };
    for (let graine = 1; graine <= 30; graine++) {
      expect(generateExercise({ objectif: `${SO}1.2`, niveau: 1, graine, francais: bank })?.aDire).toBe("un chat");
    }
  });

  it("pluriel : remarque précise pour un s mis à la place du x", () => {
    for (let graine = 1; graine <= 300; graine++) {
      const ex = generateExercise({ objectif: `${SO}5.1.2.2`, niveau: 1, graine, francais: BANKS["4e"] });
      const singular = /^une? (\S+) → des ___$/.exec(ex?.enonce ?? "")?.[1];
      if (ex === null || singular === undefined) throw new Error("pluriel absent");
      expect(singular).toMatch(/(?:au|eu)$/);
      expect(checkExercise(ex, `${singular}s`).remarque).toMatch(/^après -(?:e?au|eu), on ajoute un x$/);
    }
  });

  it("conjugaison : formes d'Usito, temps de l'année, erreur de personne reconnue", () => {
    const seen = new Set<string>();
    for (let graine = 1; graine <= 400; graine++) {
      const ex = generateExercise({ objectif: `${CM}1.5.3`, niveau: 1, graine, francais: BANKS["3e"] });
      if (ex === null) throw new Error("conjugaison absente");
      expect(ex.consigne).toMatch(/^Conjugue le verbe (avoir|être|aimer) à l'indicatif présent\.$/);
      seen.add(ex.consigne);
      if (ex.enonce === "tu ___ (aimer)") {
        expect(checkExercise(ex, "aimes").statut).toBe("juste");
        expect(checkExercise(ex, "tu aimes").statut).toBe("juste");
        expect(checkExercise(ex, "aime").remarque).toBe("c'est la forme avec « j' » : regarde le pronom");
      }
    }
    expect(seen.size).toBe(3);
    // Temps choisi avec l'enfant : respecté, quel que soit le niveau.
    for (let graine = 1; graine <= 50; graine++) {
      const ex = generateExercise({ objectif: `${CM}1.5.3`, niveau: 1, graine, francais: BANKS["4e"], temps: "futur-simple" });
      expect(ex?.consigne).toMatch(/à l'indicatif futur simple\.$/);
    }
    const presentOnly: FrenchBank = {
      mots: [],
      verbes: [{ infinitif: "aimer", temps: { "indicatif-present": BANKS["3e"].verbes[2]!.temps["indicatif-present"]! }, participePasse: [] }],
    };
    expect(generateExercise({ objectif: `${CM}1.5.3`, niveau: 1, graine: 1, francais: presentOnly, temps: "imparfait" })).toBeNull();
    // Manger et commencer : 4e année seulement (annexe 8).
    for (let graine = 1; graine <= 300; graine++) {
      const ex = generateExercise({ objectif: `${CM}1.5.3`, niveau: 2, graine, francais: BANKS["3e"] });
      expect(ex?.consigne).not.toMatch(/manger|commencer/);
    }
  });

  it("accords : l'adjectif prend le s du nom au pluriel", () => {
    for (let graine = 1; graine <= 200; graine++) {
      const ex = generateExercise({ objectif: `${AC}1.2.1`, niveau: 1, graine, francais: BANKS["3e"] });
      if (ex?.saisie === "manipuler") continue; // variante « toucher les receveurs »
      const m = /^des (\S+) ___ \((\S+)\)$/.exec(ex?.enonce ?? "");
      if (ex === null || m === null) throw new Error(`accord absent : ${ex?.enonce}`);
      expect(checkExercise(ex, `${m[2]}s`).statut).toBe("juste");
      expect(checkExercise(ex, m[2] ?? "").remarque).toBe("le nom est au pluriel : l'adjectif aussi");
    }
    for (let graine = 1; graine <= 200; graine++) {
      const ex = generateExercise({ objectif: `${AC}1.1.1`, niveau: 2, graine, francais: BANKS["3e"] });
      if (ex?.saisie === "manipuler") continue; // variante « toucher les receveurs »
      if (ex?.reponse.kind !== "choix") throw new Error("choix attendu");
      const shown = ex.enonce.replace("___ ", "");
      const isPlural = !BANKS["3e"].mots.some((m) => m.mot === shown);
      expect(ex.reponse.options[ex.reponse.correct] === "des").toBe(isPlural);
    }
  });
});
