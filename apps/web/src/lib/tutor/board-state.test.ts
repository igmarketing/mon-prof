import { describe, expect, it } from "vitest";
import type { BoardExercise, BoardState } from "@/components/board";
import { isAnswered, manipulationKey, showsManipulation, withVisual } from "./board-state";

function exercise(over: Partial<BoardExercise> = {}): BoardExercise {
  return {
    id: "ex-1",
    consigne: "Touche les parts pour colorier la fraction.",
    enonce: "Colorie 1/2 du cercle.",
    saisie: "manipuler",
    choix: null,
    niveau: 1,
    ecoute: false,
    manipulation: { kind: "colorier", visuel: { type: "fraction_forme", forme: "cercle", parts: 2, colorees: 0, montrerFraction: false } },
    examen: null,
    francais: false,
    statut: "attente",
    tentatives: 0,
    ...over,
  };
}

const VISUAL: NonNullable<BoardState["visual"]> = {
  spec: { type: "fraction_forme", forme: "cercle", parts: 2, colorees: 1, montrerFraction: false },
  description: "Un cercle en 2 parts égales, 1 colorée.",
  etapes: 1,
  step: null,
};

describe("tableau : un élément actif à la fois", () => {
  it("un exercice réussi quitte le tableau quand un nouveau visuel arrive", () => {
    const board = withVisual({ exercise: exercise({ statut: "juste", tentatives: 1 }), visual: null }, VISUAL);
    expect(board).toEqual({ exercise: null, visual: VISUAL });
  });

  it("un exercice en cours reste : le visuel vient l'aider", () => {
    for (const statut of ["attente", "faux"] as const) {
      const ex = exercise({ statut, tentatives: statut === "faux" ? 1 : 0 });
      expect(withVisual({ exercise: ex, visual: null }, VISUAL)).toEqual({ exercise: ex, visual: VISUAL });
    }
  });
});

describe("tableau : réponse par manipulation", () => {
  it("la manipulation réussie reste au tableau ; une question de mini-examen manquée s'en va", () => {
    expect(showsManipulation(exercise())).toBe(true);
    expect(showsManipulation(exercise({ statut: "faux", tentatives: 1 }))).toBe(true);
    expect(showsManipulation(exercise({ statut: "juste", tentatives: 1 }))).toBe(true);
    const examen = { numero: 2, total: 5 };
    expect(showsManipulation(exercise({ examen, statut: "juste", tentatives: 1 }))).toBe(true);
    expect(showsManipulation(exercise({ examen, statut: "faux", tentatives: 1 }))).toBe(false);
    expect(showsManipulation(exercise({ manipulation: null, saisie: "pave" }))).toBe(false);
  });

  it("répondu : réussi, ou une seule chance au mini-examen", () => {
    expect(isAnswered(exercise({ statut: "juste", tentatives: 1 }))).toBe(true);
    expect(isAnswered(exercise({ statut: "faux", tentatives: 1 }))).toBe(false);
    expect(isAnswered(exercise({ examen: { numero: 1, total: 5 }, statut: "faux", tentatives: 1 }))).toBe(true);
  });

  it("ranger : le mot revient après une erreur, pas après la bonne réponse", () => {
    const ranger = { kind: "ranger" as const, mot: "chat", boites: ["nom" as const, "verbe" as const] };
    const first = manipulationKey(exercise({ manipulation: ranger }));
    const afterError = manipulationKey(exercise({ manipulation: ranger, statut: "faux", tentatives: 1 }));
    const afterSuccess = manipulationKey(exercise({ manipulation: ranger, statut: "juste", tentatives: 2 }));
    expect(afterError).not.toBe(first);
    expect(afterSuccess).toBe(afterError);
    // Réussi du premier coup : rien ne bouge.
    expect(manipulationKey(exercise({ manipulation: ranger, statut: "juste", tentatives: 1 }))).toBe(first);
  });

  it("colorier : l'enfant garde son travail d'un essai à l'autre", () => {
    expect(manipulationKey(exercise({ statut: "faux", tentatives: 3 }))).toBe("ex-1");
    expect(manipulationKey(exercise({ statut: "juste", tentatives: 4 }))).toBe("ex-1");
  });
});
