import { frenchDataForGrade, loadCurriculum, objectivesForGrade } from "@mon-prof/curriculum";
import { describe, expect, it } from "vitest";
import {
  checkAnswer,
  checkExercise,
  FAMILIES,
  FAMILY_IDS,
  familyForObjective,
  generateExercise,
  type Level,
  parseFraction,
  parseNumber,
  wordsToNumber,
} from "./index";

describe("lecture des nombres dits ou écrits", () => {
  it("lit les nombres en mots, à la québécoise", () => {
    const cases: [string, number][] = [
      ["zéro", 0],
      ["quarante-deux", 42],
      ["vingt et un", 21],
      ["soixante-dix-sept", 77],
      ["quatre-vingts", 80],
      ["quatre-vingt-dix-neuf", 99],
      ["cent", 100],
      ["deux cent trente-quatre", 234],
      ["mille", 1000],
      ["deux mille cinq cent trente", 2530],
      ["douze mille quatre cent cinquante", 12450],
      ["quatre-vingt-dix-neuf mille neuf cent quatre-vingt-dix-neuf", 99999],
    ];
    for (const [text, value] of cases) expect(wordsToNumber(text), text).toBe(value);
    expect(wordsToNumber("banane")).toBeNull();
  });

  it("trouve le nombre dans une réponse d'enfant (en centièmes)", () => {
    const cases: [string, number | null][] = [
      ["42", 4200],
      ["12 450", 1245000],
      ["12 450", 1245000],
      ["3,5", 350],
      ["3.5", 350],
      ["0,07", 7],
      ["ça fait 56.", 5600],
      ["Euh... cinquante-six !", 5600],
      ["huit fois sept, cinquante-six", 5600],
      ["trois virgule cinq", 350],
      ["deux virgule zéro cinq", 205],
      ["deux virgule vingt-cinq", 225],
      ["trois et demi", 350],
      ["je sais pas", null],
      ["", null],
    ];
    for (const [text, value] of cases) expect(parseNumber(text), text).toBe(value);
  });

  it("lit les fractions écrites, dites ou transcrites", () => {
    const cases: [string, { num: number; den: number } | null][] = [
      ["3/8", { num: 3, den: 8 }],
      ["3 / 8", { num: 3, den: 8 }],
      ["3 sur 8", { num: 3, den: 8 }],
      ["trois sur huit", { num: 3, den: 8 }],
      ["c'est trois huitièmes", { num: 3, den: 8 }],
      ["un demi", { num: 1, den: 2 }],
      ["une demie", { num: 1, den: 2 }],
      ["la moitié", { num: 1, den: 2 }],
      ["deux tiers", { num: 2, den: 3 }],
      ["trois quarts", { num: 3, den: 4 }],
      ["C'est quoi 1/4?", { num: 1, den: 4 }],
      ["cinq douzièmes", { num: 5, den: 12 }],
      ["aucune idée", null],
    ];
    for (const [text, value] of cases) expect(parseFraction(text), text).toEqual(value);
  });
});

describe("vérification", () => {
  it("accepte 3,5 et 3.5, et repère une virgule mal placée", () => {
    const expected = { kind: "nombre" as const, centiemes: 350 };
    expect(checkAnswer(expected, "3.5").statut).toBe("juste");
    expect(checkAnswer(expected, "trois virgule cinq")).toEqual({ statut: "juste", lu: "3,5", remarque: null });
    expect(checkAnswer(expected, "35")).toEqual({ statut: "faux", lu: "35", remarque: "virgule mal placée (dix fois trop petit ou trop grand)" });
    expect(checkAnswer(expected, "je sais pas").statut).toBe("illisible");
  });

  it("accepte les fractions équivalentes si l'exercice le permet, et repère une fraction inversée", () => {
    const expected = { kind: "fraction" as const, num: 3, den: 6, equivalentes: true };
    expect(checkAnswer(expected, "un demi").statut).toBe("juste");
    expect(checkAnswer(expected, "6/3")).toMatchObject({ statut: "faux", remarque: "numérateur et dénominateur inversés" });
    expect(checkAnswer({ ...expected, equivalentes: false }, "1/2")).toMatchObject({
      statut: "faux",
      remarque: "fraction équivalente, mais pas celle demandée",
    });
  });

  it("lit un choix au bouton, en mots ou par sa valeur", () => {
    const signs = { kind: "choix" as const, options: ["<", "=", ">"], correct: 0 };
    expect(checkAnswer(signs, "<").statut).toBe("juste");
    expect(checkAnswer(signs, "c'est plus petit").statut).toBe("juste");
    expect(checkAnswer(signs, "plus grand").statut).toBe("faux");
    const numbers = { kind: "choix" as const, options: ["12 450", "12 540"], correct: 1, valeurs: [12450, 12540] };
    expect(checkAnswer(numbers, "douze mille cinq cent quarante").statut).toBe("juste");
    expect(checkAnswer(numbers, "12 450")).toMatchObject({ statut: "faux", lu: "12 450" });
    expect(checkAnswer(numbers, "le deuxième").statut).toBe("juste");
  });

  it("reconnaît une retenue oubliée", () => {
    const exercise = generateExercise({ objectif: "ma.arithmetique.operations-sur-des-nombres.A.4.b", niveau: 2, graine: 7 });
    if (exercise === null) throw new Error("exercice absent");
    const known = exercise.erreursConnues[0];
    expect(known?.remarque).toBe("retenue oubliée");
    expect(checkExercise(exercise, String((known?.centiemes ?? 0) / 100))).toMatchObject({ statut: "faux", remarque: "retenue oubliée" });
  });
});

const catalog3 = new Set(objectivesForGrade(loadCurriculum(), "3e").map((o) => o.id));
const catalog4 = new Set(objectivesForGrade(loadCurriculum(), "4e").map((o) => o.id));
const LEVELS: Level[] = [1, 2, 3];
const FRENCH_4E = frenchDataForGrade(loadCurriculum(), "4e");

/** Plus grand nombre de l'énoncé (pour vérifier les bornes du programme). */
function numbersIn(text: string): number[] {
  return [...text.replace(/ /g, "").matchAll(/\d+(?:,\d+)?/g)].map((m) => Number((m[0] ?? "0").replace(",", ".")));
}

describe("familles d'exercices", () => {
  it("sont toutes rattachées à des objectifs validés de 3e et de 4e année", () => {
    expect(FAMILIES.map((f) => f.id)).toEqual([...FAMILY_IDS]);
    for (const family of FAMILIES) {
      for (const objectif of family.objectifs) {
        expect(catalog3.has(objectif) && catalog4.has(objectif), `${family.id} : ${objectif}`).toBe(true);
        expect(familyForObjective(objectif)?.id).toBe(family.id);
      }
    }
    expect(familyForObjective("ma.inventee.1")).toBeNull();
  });

  it("donnent des exercices justes et dans les bornes, pour chaque objectif et chaque niveau", () => {
    for (const family of FAMILIES) {
      for (const objectif of family.objectifs) {
        for (const niveau of LEVELS) {
          for (let graine = 1; graine <= 150; graine++) {
            const label = `${family.id} ${objectif} niveau ${niveau} graine ${graine}`;
            const ex = generateExercise({ objectif, niveau, graine, francais: FRENCH_4E });
            if (ex === null) throw new Error(label);
            // La bonne réponse écrite est reconnue comme juste.
            expect(checkExercise(ex, ex.reponseTexte).statut, label).toBe("juste");
            // Une erreur connue n'est jamais la bonne réponse.
            for (const k of ex.erreursConnues) {
              if (ex.reponse.kind === "nombre") expect(k.centiemes, label).not.toBe(ex.reponse.centiemes);
            }
            // Bornes du 2e cycle : naturels < 100 000, décimaux jusqu'aux centièmes.
            for (const x of numbersIn(ex.enonce)) {
              expect(x, label).toBeLessThan(100_000);
              expect(Math.round(x * 100), label).toBeCloseTo(x * 100, 6);
            }
            // Consigne courte pour l'enfant.
            for (const sentence of ex.consigne.split(/(?<=[.?!])\s+/)) {
              expect(sentence.split(/\s+/).length, `${label} : ${sentence}`).toBeLessThanOrEqual(15);
            }
            if (ex.saisie === "choix") expect(ex.reponse.kind, label).toBe("choix");
            if (ex.saisie === "texte") expect(ex.reponse.kind, label).toBe("mot");
            if (ex.saisie === "manipuler") {
              expect(["nombre", "ensemble"], label).toContain(ex.reponse.kind);
              expect(ex.manipulation, label).not.toBeNull();
            }
          }
        }
      }
    }
  });

  it("respectent les énoncés officiels : faits jusqu'à 10 + 10 et 10 × 10, calcul posé d'au plus 4 chiffres", () => {
    for (let graine = 1; graine <= 300; graine++) {
      for (const niveau of LEVELS) {
        const add = generateExercise({ objectif: "ma.arithmetique.operations-sur-des-nombres.A.2.c", niveau, graine });
        const [a = 0, b = 0] = numbersIn(add?.enonce ?? "");
        if (add?.enonce.includes("+")) expect(a <= 10 && b <= 10).toBe(true);
        else expect(a <= 20 && b <= 10).toBe(true);

        const mult = generateExercise({ objectif: "ma.arithmetique.operations-sur-des-nombres.A.6.c", niveau, graine });
        const [m1 = 0, m2 = 0] = numbersIn(mult?.enonce ?? "");
        if (mult?.enonce.includes("×")) expect(m1 <= 10 && m2 <= 10).toBe(true);
        else expect(m1 <= 100 && m2 <= 10).toBe(true);

        for (const objectif of ["ma.arithmetique.operations-sur-des-nombres.A.4.b", "ma.arithmetique.operations-sur-des-nombres.A.4.c"]) {
          const ex = generateExercise({ objectif, niveau, graine });
          for (const x of numbersIn(ex?.enonce ?? "")) expect(x).toBeLessThan(10_000);
          if (ex?.reponse.kind === "nombre") expect(ex.reponse.centiemes).toBeGreaterThan(0);
        }
      }
    }
  });

  it("met les retenues au bon niveau : aucune au niveau 1, au moins une aux niveaux 2 et 3", () => {
    for (let graine = 1; graine <= 100; graine++) {
      const easy = generateExercise({ objectif: "ma.arithmetique.operations-sur-des-nombres.A.4.b", niveau: 1, graine });
      const hard = generateExercise({ objectif: "ma.arithmetique.operations-sur-des-nombres.A.4.b", niveau: 2, graine });
      expect(easy?.erreursConnues).toEqual([]);
      expect(hard?.erreursConnues.map((e) => e.remarque)).toEqual(["retenue oubliée"]);
    }
  });

  it("donne le même exercice pour la même graine, et une situation avec le thème de l'enfant", () => {
    const args = { objectif: "ma.arithmetique.operations-sur-des-nombres.A.4.c", niveau: 2 as const, graine: 42 };
    expect(generateExercise(args)).toEqual(generateExercise(args));
    const themed = generateExercise({ ...args, theme: { objets: "cartes Pokémon", prenom: "Samuel", fille: false } });
    expect(themed?.enonce).toMatch(/^Samuel a [\d ]+ cartes Pokémon\. Il en donne [\d ]+\. Combien lui en reste-t-il \?$/);
    const girl = generateExercise({
      objectif: "ma.arithmetique.operations-sur-des-nombres.A.4.b",
      niveau: 1,
      graine: 3,
      theme: { objets: "rondelles", prenom: "Léa", fille: true },
    });
    expect(girl?.enonce).toMatch(/Elle en reçoit .* Combien en a-t-elle maintenant \?$/);
  });

  it("accorde les noms : « 1 cœur orange sur 3 », jamais « 1 boîtes »", () => {
    for (let graine = 1; graine <= 300; graine++) {
      for (const niveau of LEVELS) {
        const groupe = generateExercise({ objectif: "ma.arithmetique.sens-et-ecriture-des-nombres.B.3", niveau, graine });
        expect(groupe?.enonce ?? "").not.toMatch(/^1 \S+s /);
        const boites = generateExercise({
          objectif: "ma.arithmetique.operations-sur-des-nombres.A.6.a",
          niveau,
          graine,
          theme: { objets: "rondelles", prenom: "Léa", fille: true },
        });
        expect(boites?.enonce ?? "").not.toMatch(/\b1 boîtes|de 1 rondelles/);
      }
    }
  });

  it("pose la question de la valeur d'un chiffre qui n'apparaît qu'une fois", () => {
    for (let graine = 1; graine <= 200; graine++) {
      const ex = generateExercise({ objectif: "ma.arithmetique.sens-et-ecriture-des-nombres.A.5", niveau: 3, graine });
      const m = /^([\d ]+) : le chiffre (\d) vaut \?$/.exec(ex?.enonce ?? "");
      if (m === null) continue;
      const digits = (m[1] ?? "").replace(/ /g, "");
      expect([...digits].filter((d) => d === m[2]).length).toBe(1);
    }
  });
});
