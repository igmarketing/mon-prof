import { describe, expect, it } from "vitest";
import { HOLD_THRESHOLD_MS, onPress, onRelease } from "./push-to-talk";

describe("bouton micro", () => {
  it("un appui au repos commence l'écoute", () => {
    expect(onPress({ listening: false, busy: false })).toBe("start");
  });

  it("un appui pendant l'écoute envoie (deuxième clic)", () => {
    expect(onPress({ listening: true, busy: false })).toBe("stop");
  });

  it("un appui pendant la lecture de la parole est ignoré", () => {
    expect(onPress({ listening: false, busy: true })).toBe("ignore");
  });

  it("clic court : on continue d'écouter jusqu'au prochain clic", () => {
    expect(onRelease(true, 120)).toBe("keep-listening");
  });

  it("bouton maintenu : relâcher envoie", () => {
    expect(onRelease(true, HOLD_THRESHOLD_MS)).toBe("stop");
    expect(onRelease(true, 2500)).toBe("stop");
  });

  it("le relâchement du clic qui a envoyé ne fait rien", () => {
    expect(onRelease(false, 50)).toBe("ignore");
  });
});
