import { describe, expect, it } from "vitest";
import { phrasesFromHint } from "@/lib/speech/phrases";
import { encodeWav } from "@/lib/speech/wav";
import { appendSilence } from "./azure-stt";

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

describe("appendSilence", () => {
  it("ajoute le silence demandé et met l'en-tête à jour", () => {
    const wav = Buffer.from(encodeWav(new Float32Array([0.5, -0.5, 0.25])));
    const padded = appendSilence(wav, 500);
    // 500 ms à 16 kHz = 8 000 échantillons de 2 octets.
    expect(padded.length).toBe(wav.length + 16_000);
    expect(padded.readUInt32LE(4)).toBe(padded.length - 8);
    expect(padded.readUInt32LE(40)).toBe(6 + 16_000);
    // L'audio d'origine est intact, la suite est muette.
    expect(padded.subarray(44, wav.length).equals(wav.subarray(44))).toBe(true);
    expect(padded.subarray(wav.length).every((byte) => byte === 0)).toBe(true);
  });

  it("rend tel quel un fichier qui n'est pas un WAV attendu", () => {
    const notWav = Buffer.from("pas un fichier audio");
    expect(appendSilence(notWav, 500)).toBe(notWav);
    const truncated = Buffer.from(encodeWav(new Float32Array([0.1, 0.2]))).subarray(0, 46);
    expect(appendSilence(truncated, 500)).toBe(truncated);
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
