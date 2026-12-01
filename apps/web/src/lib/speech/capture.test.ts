import { describe, expect, it } from "vitest";
import { joinTranscript } from "./live-azure";
import { SampleRing, StreamResampler } from "./resample";
import { concatSamples, floatToPcm16, samplesForMs } from "./wav";

function sine(frequency: number, rate: number, seconds: number): Float32Array {
  return Float32Array.from({ length: Math.round(rate * seconds) }, (_, i) =>
    Math.sin((2 * Math.PI * frequency * i) / rate),
  );
}

/** Amplitude crête au milieu du signal (on ignore le début et la fin du filtre). */
function peak(samples: Float32Array): number {
  const middle = samples.subarray(Math.floor(samples.length / 4), Math.floor((samples.length * 3) / 4));
  return middle.reduce((max, s) => Math.max(max, Math.abs(s)), 0);
}

describe("StreamResampler", () => {
  it("passe de 48 kHz à 16 kHz : un tiers des échantillons", () => {
    const out = new StreamResampler(48_000, 16_000).push(sine(440, 48_000, 0.5));
    // Le filtre retient environ 1 ms à la fin, rendue au morceau suivant.
    expect(out.length).toBeGreaterThan(7950);
    expect(out.length).toBeLessThanOrEqual(8000);
  });

  it("garde la parole (1 kHz) intacte", () => {
    const out = new StreamResampler(48_000, 16_000).push(sine(1000, 48_000, 0.5));
    expect(peak(out)).toBeGreaterThan(0.97);
    expect(peak(out)).toBeLessThan(1.03);
  });

  it("coupe les aigus au-dessus de 8 kHz au lieu de les replier dans la parole", () => {
    // 10 kHz ne peut pas exister à 16 kHz : sans filtre, il deviendrait un faux son à 6 kHz.
    const out = new StreamResampler(48_000, 16_000).push(sine(10_000, 48_000, 0.5));
    expect(peak(out)).toBeLessThan(0.02);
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
    joined.forEach((value, i) => expect(value).toBeCloseTo(whole[i] ?? NaN, 6));
  });

  it("ne touche à rien quand le navigateur fournit déjà du 16 kHz", () => {
    const input = new Float32Array([0.1, -0.2, 0.3]);
    expect(Array.from(new StreamResampler(16_000, 16_000).push(input))).toEqual(Array.from(input));
  });

  it("repart de zéro après reset", () => {
    const resampler = new StreamResampler(48_000, 16_000);
    const first = resampler.push(sine(440, 48_000, 0.1));
    resampler.reset();
    const again = resampler.push(sine(440, 48_000, 0.1));
    expect(Array.from(again)).toEqual(Array.from(first));
  });

  it("refuse une fréquence nulle", () => {
    expect(() => new StreamResampler(0, 16_000)).toThrow();
  });
});

describe("SampleRing (pré-écoute)", () => {
  it("rend les derniers échantillons dans l'ordre, même après un tour complet", () => {
    const ring = new SampleRing(5);
    ring.push(new Float32Array([1, 2, 3]));
    ring.push(new Float32Array([4, 5, 6, 7]));
    expect(Array.from(ring.latest(5))).toEqual([3, 4, 5, 6, 7]);
    expect(Array.from(ring.latest(2))).toEqual([6, 7]);
  });

  it("ne rend pas plus que ce qu'il a reçu", () => {
    const ring = new SampleRing(10);
    ring.push(new Float32Array([1, 2]));
    expect(Array.from(ring.latest(8))).toEqual([1, 2]);
    expect(ring.latest(0).length).toBe(0);
  });

  it("garde seulement la fin d'un morceau plus long que sa capacité", () => {
    const ring = new SampleRing(3);
    ring.push(new Float32Array([1, 2, 3, 4, 5]));
    expect(Array.from(ring.latest(3))).toEqual([3, 4, 5]);
    ring.clear();
    expect(ring.latest(3).length).toBe(0);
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
