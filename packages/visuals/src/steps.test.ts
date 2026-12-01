import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Visual } from "./components";
import { blocksValue, exchangeBlocks, Manipulate } from "./interactive";
import { conjugationStem, describeManipulation, parseManipulation, parseVisual, VISUAL_STEPS, VISUAL_TYPES, type VisualSpec, visualSteps } from "./index";

function spec(value: unknown): VisualSpec {
  const parsed = parseVisual(value);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.visual;
}

const svg = (v: VisualSpec, step?: number) => renderToStaticMarkup(createElement(Visual, { spec: v, step }));

describe("étapes d'animation", () => {
  it("décrit l'étape de chaque type de visuel pour le prof", () => {
    expect(Object.keys(VISUAL_STEPS).sort()).toEqual([...VISUAL_TYPES].sort());
  });

  it("compte les étapes selon ce que montre le visuel", () => {
    expect(visualSteps(spec({ type: "operation_posee", operation: "+", termes: [4527, 1386], montrerResultat: true }))).toBe(4);
    expect(visualSteps(spec({ type: "blocs_base10", nombre: 2045 }))).toBe(3);
    expect(visualSteps(spec({ type: "droite_numerique", min: 0, max: 20, pas: 1, bonds: [{ de: 3, a: 8 }, { de: 8, a: 10 }] }))).toBe(2);
    expect(visualSteps(spec({ type: "cadres_dix", groupes: [{ nombre: 9, couleur: "a", barres: 3 }] }))).toBe(2);
    expect(visualSteps(spec({ type: "grille_cent", colorees: 45 }))).toBe(5);
    expect(
      visualSteps(
        spec({
          type: "chaine_accords",
          mots: [
            { texte: "des", role: "receveur" },
            { texte: "chats", role: "donneur" },
            { texte: "noirs", role: "receveur" },
          ],
          trait: "masculin pluriel",
        }),
      ),
    ).toBe(3);
    expect(visualSteps(spec({ type: "boites_classes", mot: "rapide", boites: ["nom", "adjectif"], rangeDans: null }))).toBe(0);
  });

  it("cache les étapes pas encore atteintes, et montre tout sans étape", () => {
    const chaine = spec({
      type: "chaine_accords",
      mots: [
        { texte: "des", role: "receveur" },
        { texte: "chats", role: "donneur" },
        { texte: "noirs", role: "receveur" },
      ],
    });
    expect(svg(chaine, 0).match(/stroke-dashoffset:1/g)).toHaveLength(2);
    expect(svg(chaine, 1).match(/stroke-dashoffset:1/g)).toHaveLength(1);
    expect(svg(chaine).match(/stroke-dashoffset:1/g)).toBeNull();
    // Opération posée : le résultat apparaît colonne par colonne, les unités d'abord.
    const op = spec({ type: "operation_posee", operation: "+", termes: [27, 15], montrerResultat: true, montrerRetenues: true });
    const first = svg(op, 1);
    expect(first).toMatch(/opacity:1[^>]*>2<\/text>/);
    expect(first).toMatch(/opacity:0[^>]*>4<\/text>/);
    expect(svg(op)).toMatch(/opacity:1[^>]*>4<\/text>/);
  });

  it("colore la terminaison dans un tableau de conjugaison", () => {
    expect(conjugationStem(["aime", "aimes", null, "aimons", "aimez", "aiment"])).toBe("aim");
    expect(conjugationStem(["ai eu", "as eu"])).toBeNull();
    expect(conjugationStem(["suis", "es", "est"])).toBeNull();
    const table = svg(
      spec({
        type: "tableau_conjugaison",
        verbe: "aimer",
        temps: "indicatif présent",
        lignes: [
          { pronom: "j'", forme: "aime" },
          { pronom: "nous", forme: "aimons" },
        ],
      }),
    );
    expect(table).toContain(">ons</tspan>");
  });
});

describe("manipulations", () => {
  it("valide ce que l'enfant manipule, sans jamais la réponse", () => {
    expect(parseManipulation({ kind: "colorier", visuel: { type: "fraction_forme", forme: "rectangle", parts: 4, colorees: 0 } }).ok).toBe(true);
    expect(parseManipulation({ kind: "placer", visuel: { type: "droite_numerique", min: 0, max: 20, pas: 1, etiquetteChaque: 5 } }).ok).toBe(true);
    expect(parseManipulation({ kind: "construire", chiffres: 5 }).ok).toBe(false);
    expect(parseManipulation({ kind: "toucher", mots: ["des", "chats"], donneur: 2 }).ok).toBe(false);
    expect(parseManipulation({ kind: "ranger", mot: "<b>", boites: ["nom", "verbe"] }).ok).toBe(false);
  });

  it("décrit la manipulation pour le prof", () => {
    const m = parseManipulation({ kind: "toucher", mots: ["des", "chats", "noirs"], donneur: 1 });
    if (!m.ok) throw new Error(m.error);
    expect(describeManipulation(m.manipulation)).toBe("toucher, dans « des chats noirs », les mots qui reçoivent le genre et le nombre du nom « chats »");
  });

  it("dessine chaque manipulation avec un bouton OK", () => {
    const all = [
      { kind: "colorier", visuel: { type: "fraction_forme", forme: "cercle", parts: 8, colorees: 0 } },
      { kind: "colorier", visuel: { type: "fraction_collection", total: 9, colores: 0, objet: "etoile" } },
      { kind: "colorier", visuel: { type: "grille_cent", colorees: 0 } },
      { kind: "placer", visuel: { type: "droite_numerique", min: 40, max: 60, pas: 1, etiquetteChaque: 5 } },
      { kind: "construire", chiffres: 3 },
      { kind: "toucher", mots: ["des", "chats", "noirs"], donneur: 1 },
    ];
    for (const raw of all) {
      const m = parseManipulation(raw);
      if (!m.ok) throw new Error(m.error);
      const html = renderToStaticMarkup(createElement(Manipulate, { m: m.manipulation, disabled: false, onSubmit: () => {} }));
      expect(html, raw.kind).toContain(">OK</button>");
    }
    const ranger = parseManipulation({ kind: "ranger", mot: "rapide", boites: ["nom", "adjectif", "verbe"] });
    if (!ranger.ok) throw new Error(ranger.error);
    const html = renderToStaticMarkup(createElement(Manipulate, { m: ranger.manipulation, disabled: false, onSubmit: () => {} }));
    expect(html).toContain('aria-label="Boîte Adjectif"');
    expect(html).toContain('tabindex="0"');
  });

  it("compte la valeur des blocs et échange 10 contre 1 sans la changer", () => {
    expect(blocksValue([0, 2, 4, 7])).toBe(247);
    const counts = [0, 2, 3, 17];
    const exchanged = exchangeBlocks(counts, 3);
    expect(exchanged).toEqual([0, 2, 4, 7]);
    expect(blocksValue(exchanged)).toBe(blocksValue(counts));
    expect(exchangeBlocks([0, 0, 0, 9], 3)).toEqual([0, 0, 0, 9]);
  });
});
