import { describe, expect, it } from "vitest";
import { joinTranscript } from "./live-azure";
import { StreamResampler } from "./resample";
import { concatSamples, floatToPcm16, samplesForMs } from "./wav";

describe("StreamResampler", () => {
  it("passe de 48 kHz à 16 kHz : un échantillon sur trois, moyenné", () => {
    const resampler = new StreamResampler(48_000, 16_000);
    const out = resampler.push(new Float32Array([0, 0.3, 0.6, 0.9, 0.9, 0.9]));
    expect(Array.from(out)).toEqual([expect.closeTo(0.3), expect.closeTo(0.9)]);
  });

  it("donne le même résultat, que l'audio arrive d'un bloc ou en morceaux (44,1 kHz)", () => {
    const input = Float32Array.from({ length: 4410 }, (_, i) => Math.sin(i / 7));
    const whole = new StreamResampler(44_100, 16_000).push(input);
    const chunked = new StreamResampler(44_100, 16_000);
    const parts: Float32Array[] = [];
    for (let i = 0; i < input.length; i += 128) {
      parts.push(chunked.push(input.subarray(i, i + 128)));
    }
    const joined = concatSamples(parts);
    expect(joined.length).toBe(whole.length);
    expect(joined.length).toBe(1600); // 0,1 s à 16 kHz
    joined.forEach((value, i) => expect(value).toBeCloseTo(whole[i] ?? NaN, 6));
  });

  it("repart de zéro après reset", () => {
    const resampler = new StreamResampler(48_000, 16_000);
    resampler.push(new Float32Array([1, 1]));
    resampler.reset();
    expect(Array.from(resampler.push(new Float32Array([0.5, 0.5, 0.5])))).toEqual([0.5]);
  });

  it("refuse une fréquence nulle", () => {
    expect(() => new StreamResampler(0, 16_000)).toThrow();
  });
});

describe("audio PCM", () => {
  it("convertit en 16 bits en bornant les valeurs", () => {
    expect(Array.from(floatToPcm16(new Float32Array([0, 1, -1, 2, -2])))).toEqual([
      0, 0x7fff, -0x8000, 0x7fff, -0x8000,
    ]);
  });

  it("calcule le nombre d'échantillons d'une durée", () => {
    expect(samplesForMs(500)).toBe(8000);
    expect(samplesForMs(250, 48_000)).toBe(12_000);
  });
});

describe("joinTranscript", () => {
  it("recolle les morceaux confirmés et le morceau en cours", () => {
    expect(joinTranscript(["Est-ce que tu peux m'expliquer ce qu'est un?"], "carré")).toBe(
      "Est-ce que tu peux m'expliquer ce qu'est un? carré",
    );
  });

  it("ignore les morceaux vides", () => {
    expect(joinTranscript(["", "  Salut. "], " ")).toBe("Salut.");
  });
});
