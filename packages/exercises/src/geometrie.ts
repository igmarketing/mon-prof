import { figureFacts, QUAD_FIGURES, QUAD_NAMES, QUAD_VARIANTS, type QuadFacts, type QuadFigure, type VisualSpecInput } from "@mon-prof/visuals";
import type { KnownError } from "./answers";
import type { Exercise, Family } from "./families";
import type { Rng } from "./rng";

/**
 * Géométrie (2 décembre 2026, après la première séance : le prof n'avait aucun visuel ni
 * exercice de géométrie). Objectifs du PDA, géométrie C (p. 15), 3e et 4e année :
 * C.5 « Identifier et construire des droites parallèles et des droites perpendiculaires »,
 * C.6 « Décrire des quadrilatères (parallélisme, perpendicularité, angle droit, angle aigu,
 * angle obtus, etc.) », C.7 « Classifier des quadrilatères ». Le code tire la figure, calcule
 * ce qui est juste (`figureFacts`) et vérifie ce que l'enfant touche ou choisit.
 */

const GEO = "ma.geometrie.geometrie.";

interface Shape {
  figure: QuadFigure;
  variante: number;
}

const ALL_SHAPES: Shape[] = QUAD_FIGURES.flatMap((figure) => Array.from({ length: QUAD_VARIANTS }, (_, variante) => ({ figure, variante })));
const shapes = (...items: [QuadFigure, number[]][]): Shape[] => items.flatMap(([figure, vs]) => vs.map((variante) => ({ figure, variante })));

/**
 * La forme de l'exercice : celle de la figure demandée par le prof si elle convient à la tâche,
 * sinon une forme du niveau, en évitant les figures déjà réussies (`eviter`) tant qu'il en reste.
 */
function pickShape(
  rng: Rng,
  pool: readonly Shape[],
  ok: (facts: QuadFacts) => boolean,
  figure: QuadFigure | null | undefined,
  eviter: readonly QuadFigure[] = [],
): Shape {
  const fits = (s: Shape) => ok(figureFacts(s.figure, s.variante));
  const asked = figure === null || figure === undefined ? [] : ALL_SHAPES.filter((s) => s.figure === figure && fits(s));
  if (asked.length > 0) return rng.pick(asked);
  const fresh = (list: readonly Shape[]) => list.filter((s) => fits(s) && !eviter.includes(s.figure));
  const candidates = [fresh(pool), fresh(ALL_SHAPES), pool.filter(fits), ALL_SHAPES.filter(fits)].find((list) => list.length > 0) ?? ALL_SHAPES;
  return rng.pick(candidates);
}

const figureVisual = (s: Shape, marques: ("prolonger" | "paralleles" | "angles_droits" | "cotes_egaux")[]): VisualSpecInput => ({
  type: "quadrilatere",
  figure: s.figure,
  variante: s.variante,
  marques,
});

/** Un angle droit de référence (le coin d'une feuille), pour comparer les angles. */
const RIGHT_ANGLE_REFERENCE: VisualSpecInput = {
  type: "dessin",
  titre: "Un angle droit : le coin d'une feuille",
  formes: [
    { forme: "polygone", points: [[5, 3], [15, 3], [15, 12], [5, 12]], couleur: "noir", rempli: false },
    { forme: "polygone", points: [[5, 11], [6, 11], [6, 12], [5, 12]], couleur: "orange", rempli: true },
    { forme: "texte", a: [9, 10], texte: "angle droit", couleur: "orange", taille: "moyen" },
  ],
};

const selection = (facts: QuadFacts, indices: readonly number[]) => indices.map((i) => facts.sides[i] ?? "").join(", ");

const cotesParalleles: Family = {
  id: "cotes-paralleles",
  titre: "Toucher 2 côtés parallèles ou perpendiculaires d'un quadrilatère, au tableau (niveau 1 : figures droites ; 2 : figures penchées ; 3 : côtés perpendiculaires)",
  objectifs: [`${GEO}C.5`],
  theme: false,
  generate({ objectif, niveau, rng, figure, eviter }): Exercise {
    if (niveau === 3) {
      const s = pickShape(rng, shapes(["rectangle", [0, 1, 2]], ["carre", [0, 1, 2]], ["trapeze", [1]]), (f) => f.perpendicularPairs.length > 0, figure, eviter);
      const facts = figureFacts(s.figure, s.variante);
      const [first, ...others] = facts.perpendicularPairs;
      return {
        famille: "cotes-paralleles",
        objectif,
        niveau,
        consigne: "Touche 2 côtés, puis appuie sur OK.",
        enonce: "Trouve 2 côtés perpendiculaires.",
        reponse: { kind: "ensemble", elements: facts.sides, attendus: first ?? [], alternatives: others },
        saisie: "manipuler",
        manipulation: { kind: "toucher_figure", visuel: { type: "quadrilatere", figure: s.figure, variante: s.variante }, cible: "cotes" },
        visuel: figureVisual(s, ["prolonger"]),
        erreursConnues: [
          [0, 2],
          [1, 3],
        ].map(
          (pair): KnownError => ({
            texte: selection(facts, pair),
            remarque: "ces deux côtés ne se touchent pas : des côtés perpendiculaires se rencontrent et forment un angle droit",
          }),
        ),
      };
    }
    const pool =
      niveau === 1
        ? shapes(["trapeze", [0, 1]], ["rectangle", [0, 1]], ["carre", [0, 1]], ["parallelogramme", [0]])
        : shapes(["parallelogramme", [1, 2]], ["losange", [0, 1, 2]], ["trapeze", [2]], ["rectangle", [2]], ["carre", [2]]);
    const s = pickShape(rng, pool, (f) => f.parallelPairs.length > 0, figure, eviter);
    const facts = figureFacts(s.figure, s.variante);
    const [first, ...others] = facts.parallelPairs;
    return {
      famille: "cotes-paralleles",
      objectif,
      niveau,
      consigne: "Touche 2 côtés, puis appuie sur OK.",
      enonce: "Trouve 2 côtés parallèles.",
      reponse: { kind: "ensemble", elements: facts.sides, attendus: first ?? [], alternatives: others },
      saisie: "manipuler",
      manipulation: { kind: "toucher_figure", visuel: { type: "quadrilatere", figure: s.figure, variante: s.variante }, cible: "cotes" },
      visuel: figureVisual(s, ["prolonger"]),
      erreursConnues: [0, 1, 2, 3].map(
        (i): KnownError => ({
          texte: selection(facts, [i, (i + 1) % 4]),
          remarque: "ces deux côtés se touchent : des côtés parallèles ne se rencontrent jamais, même prolongés",
        }),
      ),
    };
  },
};

const ANGLE_TASKS = {
  1: { kind: "droit", enonce: "Touche tous les angles droits.", pool: shapes(["rectangle", [0, 1, 2]], ["carre", [0, 1, 2]], ["trapeze", [1]]) },
  2: { kind: "aigu", enonce: "Touche tous les angles aigus.", pool: shapes(["trapeze", [0, 1, 2]], ["parallelogramme", [0, 1, 2]], ["losange", [0, 1, 2]], ["quelconque", [0, 1, 2]]) },
  3: { kind: "obtus", enonce: "Touche tous les angles obtus.", pool: shapes(["trapeze", [0, 1, 2]], ["parallelogramme", [0, 1, 2]], ["losange", [0, 1, 2]], ["quelconque", [0, 1, 2]]) },
} as const;

const anglesQuadrilatere: Family = {
  id: "angles-quadrilatere",
  titre: "Décrire un quadrilatère : toucher ses angles droits, aigus ou obtus, au tableau (niveau 1 : droits ; 2 : aigus ; 3 : obtus)",
  objectifs: [`${GEO}C.6`],
  theme: false,
  generate({ objectif, niveau, rng, figure, eviter }): Exercise {
    const task = ANGLE_TASKS[niveau];
    const s = pickShape(rng, task.pool, (f) => f.angleKinds.includes(task.kind), figure, eviter);
    const facts = figureFacts(s.figure, s.variante);
    const attendus = facts.angleKinds.flatMap((k, i) => (k === task.kind ? [i] : []));
    const all = facts.angles.join(", ");
    return {
      famille: "angles-quadrilatere",
      objectif,
      niveau,
      consigne: "Touche les angles, puis appuie sur OK.",
      enonce: task.enonce,
      reponse: { kind: "ensemble", elements: facts.angles, attendus },
      saisie: "manipuler",
      manipulation: { kind: "toucher_figure", visuel: { type: "quadrilatere", figure: s.figure, variante: s.variante }, cible: "angles" },
      visuel: RIGHT_ANGLE_REFERENCE,
      erreursConnues: attendus.length < 4 ? [{ texte: all, remarque: "pas tous : compare chaque angle avec le coin d'une feuille" }] : [],
    };
  },
};

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const nommerQuadrilatere: Family = {
  id: "nommer-quadrilatere",
  titre: "Classer un quadrilatère : choisir son nom (niveau 1 : carré, rectangle, losange ; 2 : parallélogramme, trapèze ; 3 : figures tournées)",
  objectifs: [`${GEO}C.7`],
  theme: false,
  generate({ objectif, niveau, rng, figure, eviter }): Exercise {
    const pool =
      niveau === 1
        ? shapes(["carre", [0, 1]], ["rectangle", [0, 1]], ["losange", [0, 1]])
        : niveau === 2
          ? shapes(["parallelogramme", [0, 1, 2]], ["trapeze", [0, 1, 2]], ["rectangle", [0, 1]], ["losange", [0, 1]], ["quelconque", [0, 1]])
          : ALL_SHAPES.filter((s) => s.variante === 2 || s.figure === "parallelogramme" || s.figure === "trapeze");
    const s = pickShape(rng, pool, () => true, figure, eviter);
    const facts = figureFacts(s.figure, s.variante);
    // Seul le nom le plus précis est offert parmi les noms justes : un carré est aussi un rectangle,
    // alors « rectangle » n'est jamais offert à côté de « carré ». Les autres choix sont faux.
    const wrong = QUAD_FIGURES.filter((n) => !facts.names.includes(n)).map((n) => QUAD_NAMES[n]);
    const distractors = wrong.length >= 2 ? wrong : ["triangle", "cercle"];
    const others: string[] = [];
    const left = [...distractors];
    while (others.length < 2 && left.length > 0) {
      const i = rng.int(0, left.length - 1);
      others.push(left.splice(i, 1)[0] ?? "");
    }
    const options = [QUAD_NAMES[facts.mostPrecise], ...others].map(capitalize);
    // Mélange reproductible.
    for (let i = options.length - 1; i > 0; i -= 1) {
      const j = rng.int(0, i);
      [options[i], options[j]] = [options[j] ?? "", options[i] ?? ""];
    }
    return {
      famille: "nommer-quadrilatere",
      objectif,
      niveau,
      consigne: "Regarde ses côtés et ses angles.",
      enonce: "Quel est le nom de cette figure ?",
      reponse: { kind: "choix", options, correct: options.indexOf(capitalize(QUAD_NAMES[facts.mostPrecise])) },
      saisie: "choix",
      illustration: { type: "quadrilatere", figure: s.figure, variante: s.variante },
      visuel: figureVisual(s, ["paralleles", "angles_droits", "cotes_egaux"]),
      erreursConnues: [],
    };
  },
};

export const GEOMETRY_FAMILIES: readonly Family[] = [cotesParalleles, anglesQuadrilatere, nommerQuadrilatere];
