import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Visual } from "./components";
import { columnLayout, describeVisual, formatNumber, parseVisual, VISUAL_TYPES, type VisualSpec } from "./index";

describe("notation québécoise", () => {
  it("met une espace fine pour les milliers et une virgule décimale", () => {
    expect(formatNumber(12450)).toBe("12 450");
    expect(formatNumber(12450, { separator: " " })).toBe("12 450");
    expect(formatNumber(3.5)).toBe("3,5");
    expect(formatNumber(0.07)).toBe("0,07");
    expect(formatNumber(2.5, { decimals: 2 })).toBe("2,50");
    expect(formatNumber(0.1 + 0.2)).toBe("0,3");
    expect(formatNumber(999)).toBe("999");
  });
});

describe("validation des visuels", () => {
  it("accepte un visuel cohérent et complète les valeurs par défaut", () => {
    const r = parseVisual({ type: "fraction_forme", forme: "cercle", parts: 8, colorees: 3 });
    expect(r).toEqual({ ok: true, visual: { type: "fraction_forme", forme: "cercle", parts: 8, colorees: 3, montrerFraction: false } });
  });

  it("refuse un visuel incohérent avec une erreur lisible", () => {
    const cases: [unknown, RegExp][] = [
      [{ type: "fraction_forme", forme: "rectangle", parts: 4, colorees: 5 }, /pas plus de parts colorées/],
      [{ type: "blocs_base10", nombre: 12000 }, /nombre/],
      [{ type: "droite_numerique", min: 0, max: 10, pas: 3 }, /multiple du pas/],
      [{ type: "droite_numerique", min: 0, max: 100, pas: 1 }, /au plus 40 graduations/],
      [{ type: "droite_numerique", min: 0, max: 10, pas: 1, points: [{ valeur: 12 }] }, /hors de la droite/],
      [{ type: "operation_posee", operation: "-", termes: [5, 9] }, /résultat doit être positif/],
      [{ type: "tableau_numeration", nombres: [3.456] }, /deux décimales/],
      [{ type: "suite", termes: [2, null, null, null] }, /au moins 3 termes connus/],
      [{ type: "image_ia", prompt: "un chat" }, /type/],
    ];
    for (const [value, message] of cases) {
      const r = parseVisual(value);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(message);
    }
  });
});

describe("opération posée", () => {
  it("calcule les retenues d'une addition", () => {
    const l = columnLayout("+", 4527, 1386);
    expect(l.places).toEqual([1, 2, 3, 4]);
    expect(l.top).toEqual([4, 5, 2, 7]);
    expect(l.bottom).toEqual([1, 3, 8, 6]);
    expect(l.result).toEqual([5, 9, 1, 3]);
    expect(l.marks).toEqual([null, "1", "1", null]);
    expect(l.commaAfter).toBeNull();
  });

  it("montre les emprunts d'une soustraction, même à travers un zéro", () => {
    const l = columnLayout("-", 503, 168);
    expect(l.top).toEqual([5, 0, 3]);
    expect(l.result).toEqual([3, 3, 5]);
    expect(l.marks).toEqual(["4", "9", "13"]);
  });

  it("aligne les nombres décimaux sur la virgule", () => {
    const l = columnLayout("+", 3.5, 1.25);
    expect(l.places).toEqual([4, 5, 6]);
    expect(l.top).toEqual([3, 5, 0]);
    expect(l.bottom).toEqual([1, 2, 5]);
    expect(l.result).toEqual([4, 7, 5]);
    expect(l.commaAfter).toBe(0);
  });

  it("laisse vides les zéros de tête", () => {
    const l = columnLayout("-", 1000, 999);
    expect(l.result).toEqual([null, null, null, 1]);
    expect(l.bottom).toEqual([null, 9, 9, 9]);
  });
});

const SAMPLES: VisualSpec[] = [
  { type: "cadres_dix", groupes: [{ nombre: 7, couleur: "a", barres: 0 }, { nombre: 5, couleur: "b", barres: 2 }] },
  { type: "droite_numerique", min: 0, max: 20, pas: 1, etiquetteChaque: 5, points: [{ valeur: 8, etiquette: "?" }], bonds: [{ de: 3, a: 8, etiquette: "+5" }] },
  { type: "blocs_base10", nombre: 2345 },
  { type: "tableau_numeration", nombres: [12450, 12540.5] },
  { type: "operation_posee", operation: "+", termes: [4527, 1386], montrerResultat: false, montrerRetenues: true },
  { type: "disposition_rectangulaire", rangees: 3, colonnes: 4 },
  { type: "fraction_forme", forme: "rectangle", parts: 4, colorees: 3, montrerFraction: true },
  { type: "fraction_forme", forme: "cercle", parts: 8, colorees: 3, montrerFraction: false },
  { type: "fraction_collection", total: 8, colores: 3, objet: "etoile" },
  { type: "grille_cent", colorees: 45 },
  { type: "suite", termes: [2, 5, 8, 11, null], montrerEcarts: true },
];

describe("dessins", () => {
  it("dessine chaque type de visuel en SVG accessible", () => {
    const drawn = new Set(SAMPLES.map((s) => s.type));
    expect([...drawn].sort()).toEqual([...VISUAL_TYPES].sort());
    for (const spec of SAMPLES) {
      const svg = renderToStaticMarkup(createElement(Visual, { spec }));
      expect(svg).toMatch(/^<svg/);
      expect(svg).toContain('role="img"');
      expect(svg).toContain(`aria-label="${describeVisual(spec).replace(/'/g, "&#x27;")}"`);
    }
  });

  it("écrit les nombres en notation québécoise et cache le résultat quand il le faut", () => {
    const table = renderToStaticMarkup(createElement(Visual, { spec: SAMPLES[3] as VisualSpec }));
    expect(table).toContain(">DM<");
    expect(table).toContain(">d<");
    const operation = renderToStaticMarkup(createElement(Visual, { spec: SAMPLES[4] as VisualSpec }));
    expect(operation).not.toContain(">5913<");
    expect(operation).toContain("stroke-dasharray");
    const suite = renderToStaticMarkup(createElement(Visual, { spec: SAMPLES[10] as VisualSpec }));
    expect(suite).toContain(">?<");
    expect(suite).toContain(">+3<");
  });

  it("décrit le visuel en français", () => {
    expect(describeVisual(SAMPLES[0] as VisualSpec)).toBe("Cadres de dix : 7 jetons bleus et 5 jetons orange, dont 2 barrés.");
    expect(describeVisual(SAMPLES[2] as VisualSpec)).toBe("Blocs base 10 : 2 gros cubes, 3 plaques, 4 bâtonnets, 5 petits cubes.");
    expect(describeVisual(SAMPLES[4] as VisualSpec)).toBe("Addition posée : 4 527 plus 1 386, résultat à trouver.");
  });
});
