import { TUTOR_CHARACTERS } from "@mon-prof/db/constants";
import { EMOTIONS, GESTURES } from "@mon-prof/tutor";
import { describe, expect, it } from "vitest";
import {
  cueExpression,
  EXPRESSION_NAMES,
  EXPRESSIONS,
  faceAt,
  MODE_EXPRESSION,
  REACTIONS,
  VISEME_MOUTH,
  visemeMouth,
  volumeMouth,
} from "./expressions";
import { portraitFrame, SPRITES } from "./sprites";

describe("visage du prof illustré", () => {
  it("donne une bouche à chacun des 22 visèmes, fermée pour le silence et « p b m »", () => {
    expect(VISEME_MOUTH).toHaveLength(22);
    expect(visemeMouth(0)).toBe("base");
    expect(visemeMouth(21)).toBe("base");
    expect(visemeMouth(2)).toBe("a");
    expect(visemeMouth(7)).toBe("u");
    expect(visemeMouth(18)).toBe("f");
    expect(visemeMouth(99)).toBe("base");
  });

  it("ouvre la bouche avec le volume (voix de secours)", () => {
    expect(volumeMouth(0)).toBe("base");
    expect(volumeMouth(0.2)).toBe("a");
  });

  it("a une expression pour chaque émotion et chaque geste du modèle", () => {
    for (const name of EMOTIONS) expect(cueExpression("emotion", name)).not.toBeNull();
    for (const name of GESTURES) expect(cueExpression("geste", name)).not.toBeNull();
    expect(cueExpression("geste", "inconnu")).toBeNull();
  });

  it("ne montre jamais de tristesse quand la réponse n'est pas encore juste", () => {
    expect(REACTIONS.presque).toBe("encourage");
    expect(EXPRESSIONS[REACTIONS.presque].eyes).not.toBe("fermes");
    expect(MODE_EXPRESSION.repos).toBe("neutre");
  });

  it("remplace la bouche par le son en parlant, et la garde fermée pendant les silences", () => {
    const joie = EXPRESSIONS.joie;
    expect(faceAt(joie, null, "ouverts").mouth).toBe("sourire");
    expect(faceAt(joie, "o", "ouverts").mouth).toBe("o");
    expect(faceAt(joie, "base", "ouverts").mouth).toBe("base");
  });

  it("ne cligne que si l'expression le permet", () => {
    expect(faceAt(EXPRESSIONS.neutre, null, "fermes").eyes).toBe("fermes");
    expect(faceAt(EXPRESSIONS.neutre, null, "mi").eyes).toBe("mi");
    expect(faceAt(EXPRESSIONS.surprise, null, "fermes").eyes).toBe("surpris");
  });
});

describe("morceaux des six profs", () => {
  it("existent pour chaque prof, avec toutes les variantes utilisées par les expressions", () => {
    for (const id of TUTOR_CHARACTERS) {
      const s = SPRITES[id];
      for (const name of EXPRESSION_NAMES) {
        const { eyes, mouth } = EXPRESSIONS[name];
        if (eyes !== "base") expect(s.yeux.variants, `${id} : yeux ${eyes}`).toContain(eyes);
        if (mouth !== "base") expect(s.bouche.variants, `${id} : bouche ${mouth}`).toContain(mouth);
      }
      for (const v of VISEME_MOUTH) {
        if (v !== "base") expect(s.bouche.variants, `${id} : bouche ${v}`).toContain(v);
      }
      expect(s.yeux.variants).toEqual(expect.arrayContaining(["fermes", "mi"]));
    }
  });

  it("placent les yeux au-dessus de la bouche, dans le cadre montré", () => {
    for (const id of TUTOR_CHARACTERS) {
      const s = SPRITES[id];
      const frame = portraitFrame(s);
      expect(s.yeux.y).toBeLessThan(s.bouche.y);
      expect(s.yeux.x + s.yeux.w).toBeLessThanOrEqual(s.width);
      expect(s.bouche.y + s.bouche.h).toBeLessThanOrEqual(frame.y + frame.h);
    }
  });
});
