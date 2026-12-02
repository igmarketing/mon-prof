import { loadCurriculum } from "@mon-prof/curriculum";
import { figureFacts, QUAD_NAMES } from "@mon-prof/visuals";
import { describe, expect, it } from "vitest";
import { checkExercise, familyForObjective, generateExercise, type Level } from "./index";

const GEO = "ma.geometrie.geometrie.";
const LEVELS: Level[] = [1, 2, 3];

describe("géométrie : quadrilatères", () => {
  it("les trois objectifs sont au programme validé de 3e et 4e année", () => {
    const catalog = loadCurriculum();
    for (const id of [`${GEO}C.5`, `${GEO}C.6`, `${GEO}C.7`]) {
      expect(familyForObjective(id)).not.toBeNull();
      expect(JSON.stringify(catalog)).toContain(id);
    }
  });

  it("côtés parallèles : toute paire parallèle est acceptée, deux côtés qui se touchent sont reconnus", () => {
    for (let graine = 1; graine <= 60; graine++) {
      for (const niveau of [1, 2] as Level[]) {
        const ex = generateExercise({ objectif: `${GEO}C.5`, niveau, graine });
        if (ex === null || ex.reponse.kind !== "ensemble" || ex.manipulation?.kind !== "toucher_figure") throw new Error("exercice absent");
        const facts = figureFacts(ex.manipulation.visuel.figure, ex.manipulation.visuel.variante);
        expect(ex.reponse.elements).toEqual(facts.sides);
        for (const [i, j] of facts.parallelPairs) {
          expect(checkExercise(ex, `${facts.sides[i]}, ${facts.sides[j]}`).statut).toBe("juste");
        }
        const touching = checkExercise(ex, `${facts.sides[0]}, ${facts.sides[1]}`);
        expect(touching.statut).toBe("faux");
        expect(touching.remarque).toMatch(/se touchent/);
        expect(ex.visuel).toMatchObject({ type: "quadrilatere", marques: ["prolonger"] });
      }
    }
  });

  it("côtés perpendiculaires (niveau 3) : deux côtés qui forment un angle droit", () => {
    for (let graine = 1; graine <= 40; graine++) {
      const ex = generateExercise({ objectif: `${GEO}C.5`, niveau: 3, graine });
      if (ex === null || ex.reponse.kind !== "ensemble" || ex.manipulation?.kind !== "toucher_figure") throw new Error("exercice absent");
      expect(ex.enonce).toBe("Trouve 2 côtés perpendiculaires.");
      const facts = figureFacts(ex.manipulation.visuel.figure, ex.manipulation.visuel.variante);
      for (const [i, j] of facts.perpendicularPairs) {
        expect(checkExercise(ex, `${facts.sides[i]}, ${facts.sides[j]}`).statut).toBe("juste");
      }
    }
  });

  it("la figure demandée par le prof est utilisée si elle convient", () => {
    const ex = generateExercise({ objectif: `${GEO}C.5`, niveau: 1, graine: 4, figure: "losange" });
    expect(ex?.manipulation).toMatchObject({ kind: "toucher_figure", visuel: { figure: "losange" } });
    // Un losange n'a pas d'angle droit : pour toucher des côtés perpendiculaires, le code en prend une autre.
    const perp = generateExercise({ objectif: `${GEO}C.5`, niveau: 3, graine: 4, figure: "losange" });
    expect(perp?.manipulation).not.toMatchObject({ visuel: { figure: "losange" } });
  });

  it("sans figure demandée, les figures déjà réussies sont évitées tant qu'il en reste", () => {
    for (let graine = 1; graine <= 40; graine++) {
      const ex = generateExercise({ objectif: `${GEO}C.7`, niveau: 1, graine, eviter: ["carre", "rectangle"] });
      expect(ex?.illustration).toMatchObject({ figure: "losange" });
    }
    // Toutes les figures du niveau réussies : une figure nouvelle, d'un autre niveau.
    const all = generateExercise({ objectif: `${GEO}C.7`, niveau: 1, graine: 3, eviter: ["carre", "rectangle", "losange"] });
    expect(all?.illustration).not.toMatchObject({ figure: expect.stringMatching(/^(carre|rectangle|losange)$/) });
  });

  it("angles : les angles droits, aigus ou obtus calculés par le code", () => {
    const kinds = { 1: "droit", 2: "aigu", 3: "obtus" } as const;
    for (let graine = 1; graine <= 60; graine++) {
      for (const niveau of LEVELS) {
        const ex = generateExercise({ objectif: `${GEO}C.6`, niveau, graine });
        if (ex === null || ex.reponse.kind !== "ensemble" || ex.manipulation?.kind !== "toucher_figure") throw new Error("exercice absent");
        expect(ex.manipulation.cible).toBe("angles");
        const facts = figureFacts(ex.manipulation.visuel.figure, ex.manipulation.visuel.variante);
        const expected = facts.angles.filter((_, i) => facts.angleKinds[i] === kinds[niveau]);
        expect(expected.length).toBeGreaterThan(0);
        expect(checkExercise(ex, expected.join(", ")).statut).toBe("juste");
      }
    }
  });

  it("nommer : un seul choix juste, le nom le plus précis (jamais « rectangle » à côté de « carré »)", () => {
    for (let graine = 1; graine <= 80; graine++) {
      for (const niveau of LEVELS) {
        const ex = generateExercise({ objectif: `${GEO}C.7`, niveau, graine });
        if (ex === null || ex.reponse.kind !== "choix" || ex.illustration?.type !== "quadrilatere") throw new Error("exercice absent");
        const facts = figureFacts(ex.illustration.figure, ex.illustration.variante);
        const correct = ex.reponse.options[ex.reponse.correct] ?? "";
        expect(correct.toLowerCase()).toBe(QUAD_NAMES[facts.mostPrecise]);
        // Les autres choix sont des noms qui ne conviennent pas à la figure.
        const fitting = facts.names.map((n) => QUAD_NAMES[n]);
        for (const option of ex.reponse.options) {
          if (option !== correct) expect(fitting).not.toContain(option.toLowerCase());
        }
        expect(new Set(ex.reponse.options).size).toBe(3);
        expect(ex.illustration.marques).toEqual([]);
        expect(checkExercise(ex, correct).statut).toBe("juste");
        expect(ex.premiereEtape).toMatch(/paires de côtés parallèles/);
      }
    }
  });
});
