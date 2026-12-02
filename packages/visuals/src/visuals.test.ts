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
  { type: "boites_classes", mot: "rapide", boites: ["nom", "adjectif", "verbe"], rangeDans: null },
  { type: "etiquette_mot", avant: "___", mot: "chapeau", surligne: { debut: 4, fin: 7 } },
  { type: "mot_a_trous", cases: ["m", null, "i", "s", null, "n"] },
  {
    type: "tableau_conjugaison",
    verbe: "aimer",
    temps: "indicatif présent",
    lignes: [
      { pronom: "j'", forme: "aime", surligne: false },
      { pronom: "tu", forme: null, surligne: true },
    ],
  },
  {
    type: "chaine_accords",
    mots: [
      { texte: "des", role: "receveur" },
      { texte: "chats", role: "donneur" },
      { texte: "noirs", role: "receveur" },
    ],
    trait: "masculin pluriel",
  },
  { type: "quadrilatere", figure: "trapeze", variante: 0, marques: ["paralleles", "angles_droits", "cotes_egaux"], montrerNom: true },
  {
    type: "dessin",
    titre: "Un losange",
    quadrillage: true,
    formes: [
      { forme: "polygone", points: [[10, 2], [14, 7], [10, 12], [6, 7]], couleur: "bleu", rempli: true, etiquette: "losange" },
      { forme: "segment", de: [2, 13], a: [8, 13], couleur: "orange", pointille: false, fleche: true },
      { forme: "texte", a: [16, 2], texte: "4 côtés", couleur: "noir", taille: "moyen" },
    ],
  },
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

  it("dessine les visuels de français sans donner la case à trouver", () => {
    const boites = renderToStaticMarkup(createElement(Visual, { spec: SAMPLES[11] as VisualSpec }));
    expect(boites).toContain(">rapide<");
    expect(boites).toContain(">Adjectif<");
    const etiquette = renderToStaticMarkup(createElement(Visual, { spec: SAMPLES[12] as VisualSpec }));
    expect(etiquette).toContain(">_____<");
    expect(etiquette).toContain(">eau<");
    const trous = renderToStaticMarkup(createElement(Visual, { spec: SAMPLES[13] as VisualSpec }));
    expect(trous.match(/stroke-dasharray/g)).toHaveLength(2);
    const tableau = renderToStaticMarkup(createElement(Visual, { spec: SAMPLES[14] as VisualSpec }));
    expect(tableau).toContain(">aime<");
    expect(tableau).toContain(">?<");
    const chaine = renderToStaticMarkup(createElement(Visual, { spec: SAMPLES[15] as VisualSpec }));
    expect(chaine).toContain(">masculin pluriel<");
    expect(chaine.match(/<path/g)).toHaveLength(4);
  });

  it("dessine un quadrilatère avec ses marques calculées par le code, et un dessin libre", () => {
    const quad = renderToStaticMarkup(createElement(Visual, { spec: SAMPLES[16] as VisualSpec }));
    expect(quad).toContain(">Trapèze<");
    // Une seule paire de côtés parallèles : deux traits de couleur ; aucun angle droit à marquer.
    expect(quad.match(/stroke-width="9"/g)).toHaveLength(2);
    expect(describeVisual(SAMPLES[16] as VisualSpec)).toBe(
      "Trapèze ; côtés parallèles marqués en couleur, angles droits marqués, côtés de même longueur marqués.",
    );
    const drawing = renderToStaticMarkup(createElement(Visual, { spec: SAMPLES[17] as VisualSpec }));
    expect(drawing).toContain(">losange<");
    expect(drawing).toContain(">4 côtés<");
    expect(describeVisual(SAMPLES[17] as VisualSpec)).toBe("Dessin « Un losange » : quadrilatère bleu « losange », flèche orange, texte « 4 côtés ».");
  });

  it("refuse un dessin incohérent : polygone croisé, coordonnée hors du quadrillage, balise", () => {
    const polygon = (points: number[][]) => ({ type: "dessin", formes: [{ forme: "polygone", points }] });
    expect(parseVisual(polygon([[0, 0], [4, 4], [4, 0], [0, 4]]))).toMatchObject({ ok: false, error: expect.stringMatching(/se croisent/) });
    expect(parseVisual(polygon([[0, 0], [2, 0], [4, 0], [2, 3]]))).toMatchObject({ ok: false, error: expect.stringMatching(/alignés/) });
    expect(parseVisual(polygon([[0, 0], [25, 0], [2, 3]])).ok).toBe(false);
    expect(parseVisual({ type: "dessin", formes: [{ forme: "texte", a: [1, 1], texte: "<b>allo</b>" }] }).ok).toBe(false);
    expect(parseVisual({ type: "quadrilatere", figure: "cerf-volant" }).ok).toBe(false);
  });

  it("refuse un visuel de français incohérent", () => {
    expect(parseVisual({ type: "boites_classes", mot: "rapide", boites: ["nom", "nom"] }).ok).toBe(false);
    expect(parseVisual({ type: "boites_classes", mot: "rapide", boites: ["nom", "verbe"], rangeDans: 2 }).ok).toBe(false);
    expect(parseVisual({ type: "etiquette_mot", mot: "chat", surligne: { debut: 2, fin: 9 } }).ok).toBe(false);
    expect(parseVisual({ type: "mot_a_trous", cases: ["ch", null] }).ok).toBe(false);
    expect(parseVisual({ type: "chaine_accords", mots: [{ texte: "le", role: "receveur" }, { texte: "chat", role: "receveur" }] }).ok).toBe(false);
    expect(parseVisual({ type: "etiquette_mot", mot: "<script>" }).ok).toBe(false);
    expect(parseVisual({ type: "etiquette_mot", avant: "<b>", mot: "chat" }).ok).toBe(false);
    expect(parseVisual({ type: "chaine_accords", mots: [{ texte: "<i>le</i>", role: "receveur" }, { texte: "chat", role: "donneur" }] }).ok).toBe(false);
  });

  it("décrit le visuel en français", () => {
    expect(describeVisual(SAMPLES[15] as VisualSpec)).toBe(
      "Chaîne d'accords : le nom « chats » donne son genre et son nombre (masculin pluriel) à « des » et « noirs ».",
    );
    expect(describeVisual(SAMPLES[12] as VisualSpec)).toBe("Étiquette : ___ chapeau (lettres « eau » surlignées).");
    expect(describeVisual(SAMPLES[0] as VisualSpec)).toBe("Cadres de dix : 7 jetons bleus et 5 jetons orange, dont 2 barrés.");
    expect(describeVisual(SAMPLES[2] as VisualSpec)).toBe("Blocs base 10 : 2 gros cubes, 3 plaques, 4 bâtonnets, 5 petits cubes.");
    expect(describeVisual(SAMPLES[4] as VisualSpec)).toBe("Addition posée : 4 527 plus 1 386, résultat à trouver.");
  });
});
