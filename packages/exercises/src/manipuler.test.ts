import { frenchDataForGrade, loadCurriculum } from "@mon-prof/curriculum";
import { describe, expect, it } from "vitest";
import { checkAnswer, checkExercise, generateExercise, type Level, readSelection } from "./index";

const SENS = "ma.arithmetique.sens-et-ecriture-des-nombres.";
const LEVELS: Level[] = [1, 2, 3];
const french = frenchDataForGrade(loadCurriculum(), "3e");

describe("répondre en manipulant", () => {
  it("colorier : la grille montre un nombre décimal, la forme ou la collection une fraction", () => {
    for (let graine = 1; graine <= 100; graine++) {
      for (const niveau of LEVELS) {
        const grid = generateExercise({ objectif: `${SENS}C.1`, niveau, graine });
        if (grid === null || grid.reponse.kind !== "nombre") throw new Error("grille absente");
        expect(grid.manipulation).toEqual({ kind: "colorier", visuel: { type: "grille_cent", colorees: 0 } });
        const value = Number(/Colorie (0,\d\d?) de la grille\./.exec(grid.enonce)?.[1]?.replace(",", "."));
        expect(grid.reponse.centiemes).toBe(Math.round(value * 100) * 100);

        const frac = generateExercise({ objectif: `${SENS}B.2`, niveau, graine });
        if (frac === null || frac.reponse.kind !== "nombre") throw new Error("fraction absente");
        const m = /Colorie (\d+)\/(\d+) /.exec(frac.enonce);
        const [num, den] = [Number(m?.[1]), Number(m?.[2])];
        const visuel = frac.manipulation?.kind === "colorier" ? frac.manipulation.visuel : null;
        const total = visuel?.type === "fraction_forme" ? visuel.parts : visuel?.type === "fraction_collection" ? visuel.total : 0;
        // La bonne quantité est exactement num/den du tout.
        expect(frac.reponse.centiemes / 100).toBe((total * num) / den);
        expect(Number.isInteger((total * num) / den)).toBe(true);
      }
    }
    const tenths = generateExercise({ objectif: `${SENS}C.1`, niveau: 1, graine: 3 });
    if (tenths === null || tenths.reponse.kind !== "nombre") throw new Error("grille absente");
    const rows = tenths.reponse.centiemes / 1000;
    expect(checkExercise(tenths, String(rows)).remarque).toMatch(/dixièmes : \d rangées de 10 cases$/);
  });

  it("placer : un nombre entre deux étiquettes, une graduation à côté est « tout près »", () => {
    for (let graine = 1; graine <= 100; graine++) {
      for (const niveau of LEVELS) {
        const ex = generateExercise({ objectif: `${SENS}A.10`, niveau, graine });
        if (ex === null || ex.reponse.kind !== "nombre" || ex.manipulation?.kind !== "placer") throw new Error("droite absente");
        const { min, max, pas } = ex.manipulation.visuel;
        const target = ex.reponse.centiemes / 100;
        expect(target).toBeGreaterThan(min);
        expect(target).toBeLessThan(max);
        expect(((target - min) / pas) % 5).not.toBe(0);
        expect(checkExercise(ex, String(target + pas)).remarque).toBe("tout près : compte les graduations une à une");
      }
    }
  });

  it("construire : le nombre se vérifie par sa valeur, chiffres à l'envers reconnus", () => {
    const ex = generateExercise({ objectif: `${SENS}A.4.b`, niveau: 2, graine: 5 });
    if (ex === null || ex.reponse.kind !== "nombre") throw new Error("blocs absents");
    expect(ex.manipulation).toEqual({ kind: "construire", chiffres: 3 });
    const target = ex.reponse.centiemes / 100;
    expect(checkExercise(ex, String(target)).statut).toBe("juste");
    const reversed = Number(String(target).split("").reverse().join(""));
    if (reversed !== target) expect(checkExercise(ex, String(reversed)).remarque).toMatch(/à l'envers/);
  });

  it("toucher : les mots qui reçoivent l'accord, dans n'importe quel ordre", () => {
    let seen = 0;
    for (let graine = 1; graine <= 200 && seen < 20; graine++) {
      const ex = generateExercise({ objectif: "fr.grammaire-phrase.accords.1.2.1", niveau: 2, graine, francais: french });
      if (ex?.saisie !== "manipuler" || ex.manipulation?.kind !== "toucher") continue;
      seen++;
      const [det, nom, adj] = ex.manipulation.mots;
      expect(checkExercise(ex, `${adj} et ${det}`).statut).toBe("juste");
      expect(checkExercise(ex, `${det}, ${nom}, ${adj}`).remarque).toMatch(/est le donneur/);
      expect(checkExercise(ex, det ?? "").remarque).toBe("il manque un receveur : regarde l'adjectif");
    }
    expect(seen).toBeGreaterThan(5);
  });

  it("lit une sélection de mots, et refuse un mot inconnu", () => {
    expect(readSelection(["des", "chats", "noirs"], "noirs, des")).toEqual([0, 2]);
    expect(readSelection(["des", "chats", "noirs"], "des et Noirs")).toEqual([0, 2]);
    expect(readSelection(["des", "chats", "noirs"], "des, chiens")).toBeNull();
    expect(checkAnswer({ kind: "ensemble", elements: ["des", "chats", "noirs"], attendus: [0, 2] }, "")).toMatchObject({ statut: "illisible" });
  });
});
