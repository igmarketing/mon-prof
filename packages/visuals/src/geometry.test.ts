import { describe, expect, it } from "vitest";
import { describeQuadFacts, figureFacts, QUAD_FIGURES, QUAD_VARIANTS, quadFacts } from "./geometry";

describe("quadrilatères calculés par le code", () => {
  it("chaque forme dessinée porte bien le nom de sa figure, avec des noms de côtés et d'angles distincts", () => {
    for (const figure of QUAD_FIGURES) {
      for (let v = 0; v < QUAD_VARIANTS; v += 1) {
        const facts = figureFacts(figure, v);
        expect(facts.mostPrecise, `${figure} ${v}`).toBe(figure);
        expect(new Set(facts.sides).size, `${figure} ${v} côtés`).toBe(4);
        expect(new Set(facts.angles).size, `${figure} ${v} angles`).toBe(4);
      }
    }
  });

  it("le rectangle a deux paires de côtés parallèles et quatre angles droits", () => {
    const facts = figureFacts("rectangle", 0);
    expect(facts.sides).toEqual(["côté du haut", "côté de droite", "côté du bas", "côté de gauche"]);
    expect(facts.parallelPairs).toEqual([
      [0, 2],
      [1, 3],
    ]);
    expect(facts.angleKinds).toEqual(["droit", "droit", "droit", "droit"]);
    expect(facts.names).toEqual(["quelconque", "trapeze", "parallelogramme", "rectangle"]);
  });

  it("le trapèze a une seule paire de côtés parallèles ; le trapèze à angles droits en a deux", () => {
    const facts = figureFacts("trapeze", 0);
    expect(facts.parallelPairs).toEqual([[0, 2]]);
    expect(facts.angleKinds.filter((k) => k === "droit")).toHaveLength(0);
    const right = figureFacts("trapeze", 1);
    expect(right.angleKinds.filter((k) => k === "droit")).toHaveLength(2);
    expect(right.perpendicularPairs).toEqual([
      [0, 3],
      [2, 3],
    ]);
  });

  it("le côté du haut d'une figure qui penche reste « le côté du haut »", () => {
    expect(figureFacts("parallelogramme", 0).sides).toEqual(["côté du haut", "côté de droite", "côté du bas", "côté de gauche"]);
    expect(figureFacts("trapeze", 0).angles).toEqual(["angle en haut à gauche", "angle en haut à droite", "angle en bas à droite", "angle en bas à gauche"]);
    expect(figureFacts("losange", 1).sides).toEqual(["côté en haut à droite", "côté en bas à droite", "côté en bas à gauche", "côté en haut à gauche"]);
    expect(figureFacts("losange", 1).angles).toEqual(["angle du haut", "angle de droite", "angle du bas", "angle de gauche"]);
  });

  it("un carré sur la pointe reste un carré (et c'est aussi un losange)", () => {
    const facts = figureFacts("carre", 2);
    expect(facts.mostPrecise).toBe("carre");
    expect(facts.names).toContain("losange");
    expect(facts.sides[0]).toBe("côté en haut à droite");
  });

  it("le losange a quatre côtés de même longueur, sans angle droit", () => {
    const facts = figureFacts("losange", 0);
    expect(facts.equalSides).toEqual([[0, 1, 2, 3]]);
    expect(facts.angleKinds).not.toContain("droit");
  });

  it("un quadrilatère quelconque n'a aucun côté parallèle", () => {
    const facts = quadFacts([
      [100, 70],
      [260, 40],
      [300, 200],
      [70, 180],
    ]);
    expect(facts.parallelPairs).toEqual([]);
    expect(facts.mostPrecise).toBe("quelconque");
  });

  it("décrit ce que le code sait, pour le prof", () => {
    expect(describeQuadFacts(figureFacts("trapeze", 0))).toBe(
      "Nom le plus précis : trapèze ; c'est aussi un quadrilatère ; 1 paire de côtés parallèles (côté du haut et côté du bas) ; aucun angle droit, 2 angles aigus, 2 angles obtus ; côtés de même longueur : côté de droite et côté de gauche.",
    );
  });
});
