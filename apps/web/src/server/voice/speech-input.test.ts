import { describe, expect, it } from "vitest";
import { encodeWav } from "@/lib/speech/wav";
import { phrasesFromHint } from "./azure-stt";

describe("encodeWav", () => {
  it("écrit un en-tête WAV PCM 16 kHz mono valide", () => {
    const wav = new DataView(encodeWav(new Float32Array([0, 1, -1, 0.5])));
    const ascii = (offset: number) =>
      String.fromCharCode(...[0, 1, 2, 3].map((i) => wav.getUint8(offset + i)));
    expect(ascii(0)).toBe("RIFF");
    expect(ascii(8)).toBe("WAVE");
    expect(wav.getUint16(20, true)).toBe(1); // PCM
    expect(wav.getUint16(22, true)).toBe(1); // mono
    expect(wav.getUint32(24, true)).toBe(16_000);
    expect(wav.getUint32(40, true)).toBe(8); // 4 échantillons × 2 octets
    expect(wav.byteLength).toBe(52);
  });

  it("borne les échantillons entre -1 et 1", () => {
    const wav = new DataView(encodeWav(new Float32Array([2, -2])));
    expect(wav.getInt16(44, true)).toBe(0x7fff);
    expect(wav.getInt16(46, true)).toBe(-0x8000);
  });
});

describe("phrasesFromHint", () => {
  it("garde les mots utiles de la question du prof, sans doublon", () => {
    expect(phrasesFromHint("Quelle est cette figure ? Un carré ou un triangle ? Le carré !")).toEqual([
      "quelle",
      "cette",
      "figure",
      "carré",
      "triangle",
    ]);
  });

  it("garde les apostrophes et les traits d'union à l'intérieur des mots", () => {
    expect(phrasesFromHint("Qu’est-ce qu'aujourd'hui ?")).toEqual(["qu’est-ce", "qu'aujourd'hui"]);
  });
});
