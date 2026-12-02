import { describe, expect, it } from "vitest";
import type { BoardExercise, BoardState } from "@/components/board";
import {
  afterTurn,
  isAnswered,
  manipulationKey,
  showsManipulation,
  touchChoice,
  untouchChoice,
  withBoardChoice,
  withMoveBreak,
  withNewNotion,
  withVisual,
} from "./board-state";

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

describe("tableau : une autre notion", () => {
  it("le vieux visuel s'en va ; celui montré pendant ce tour reste", () => {
    const ex = exercise();
    expect(withNewNotion({ exercise: ex, visual: VISUAL }, { keepVisual: false, dropExercise: false })).toEqual({ exercise: ex, visual: null });
    expect(withNewNotion({ exercise: null, visual: VISUAL }, { keepVisual: true, dropExercise: false })).toEqual({ exercise: null, visual: VISUAL });
  });

  it("l'exercice fini s'en va, et celui de l'ancienne notion quand le code l'a retiré", () => {
    expect(withNewNotion({ exercise: exercise({ statut: "juste", tentatives: 1 }), visual: null }, { keepVisual: false, dropExercise: false }).exercise).toBeNull();
    expect(withNewNotion({ exercise: exercise({ statut: "faux", tentatives: 1 }), visual: null }, { keepVisual: false, dropExercise: true }).exercise).toBeNull();
  });
});

describe("tableau : pause bouge", () => {
  const PAUSE = { id: "choix-3", question: "Pause bouge : on saute ! 🤸", grille: false, options: [{ id: "o1", libelle: "C'est fait !", icone: "✅", detail: null }] };

  it("la pause et son bouton prennent le tableau ; un exercice réussi et le visuel s'en vont", () => {
    const board = withMoveBreak({ exercise: exercise({ statut: "juste", tentatives: 1 }), visual: VISUAL }, PAUSE);
    expect(board).toEqual({ exercise: null, visual: null, choice: { ...PAUSE, touched: null } });
  });

  it("un exercice pas encore réussi reste, pour après la pause", () => {
    const ex = exercise({ statut: "faux", tentatives: 1 });
    expect(withMoveBreak({ exercise: ex, visual: null }, PAUSE).exercise).toEqual(ex);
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

describe("tableau : boutons de choix", () => {
  const CHOICE = {
    id: "choix-1",
    question: "As-tu un examen bientôt ?",
    grille: false,
    options: [
      { id: "o1", libelle: "Oui, en maths", icone: "🔢", detail: null },
      { id: "o2", libelle: "Non", icone: "🙂", detail: null },
    ],
  };

  it("les boutons touchés restent figés pendant la réponse du prof, puis s'en vont", () => {
    const shown = withBoardChoice({ exercise: null, visual: null }, CHOICE);
    expect(shown.choice?.touched).toBeNull();
    const touched = touchChoice(shown, "o2");
    expect(touched.choice?.touched).toBe("o2");
    // Un deuxième toucher ne change rien.
    expect(touchChoice(touched, "o1").choice?.touched).toBe("o2");
    expect(afterTurn(touched).choice).toBeNull();
  });

  it("il répond en parlant : les boutons se figent aussi ; de nouveaux boutons restent après le tour", () => {
    const spoken = touchChoice(withBoardChoice({ exercise: null, visual: null }, CHOICE), null);
    expect(spoken.choice?.touched).toBe("voix");
    const next = withBoardChoice(spoken, { ...CHOICE, id: "choix-2", question: "En maths, vous faites quoi en classe ?" });
    expect(afterTurn(next).choice?.id).toBe("choix-2");
    // Un visuel n'efface pas les boutons.
    expect(withVisual(next, VISUAL).choice?.id).toBe("choix-2");
  });
});

describe("tableau : un tour raté", () => {
  it("rend les boutons touchés à l'enfant (il n'est jamais laissé sans rien)", () => {
    const board = {
      exercise: null,
      visual: null,
      choice: { id: "choix-1", question: "Q ?", grille: false, options: [{ id: "o1", libelle: "Oui", icone: null, detail: null }], touched: "o1" },
    };
    expect(untouchChoice(board).choice?.touched).toBeNull();
    expect(untouchChoice({ exercise: null, visual: null })).toEqual({ exercise: null, visual: null });
  });
});
