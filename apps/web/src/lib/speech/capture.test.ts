import { afterEach, describe, expect, it, vi } from "vitest";
import { FinishWaiter, joinTranscript, LiveAzureRecognizer } from "./live-azure";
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

describe("FinishWaiter (fin de phrase après le relâchement)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  async function outcomeAfter(waiter: FinishWaiter, ms: number): Promise<string | null> {
    let result: string | null = null;
    void waiter.outcome.then((o) => {
      result = o;
    });
    await vi.advanceTimersByTimeAsync(ms);
    return result;
  }

  it("rend la phrase dès que le résultat final est suivi d'un court silence, sans attendre la fin de session", async () => {
    vi.useFakeTimers();
    const waiter = new FinishWaiter();
    waiter.partial();
    waiter.start(3000, 200);
    waiter.partial();
    expect(await outcomeAfter(waiter, 380)).toBeNull();
    waiter.final();
    expect(await outcomeAfter(waiter, 150)).toBeNull();
    expect(await outcomeAfter(waiter, 60)).toBe("settled");
  });

  it("attend encore si de nouveaux mots arrivent après un résultat final", async () => {
    vi.useFakeTimers();
    const waiter = new FinishWaiter();
    waiter.start(3000, 200);
    waiter.final();
    await vi.advanceTimersByTimeAsync(100);
    waiter.partial();
    expect(await outcomeAfter(waiter, 500)).toBeNull();
    waiter.final();
    expect(await outcomeAfter(waiter, 210)).toBe("settled");
  });

  it("termine tout de suite si l'enfant s'était tu avant de relâcher", async () => {
    vi.useFakeTimers();
    const waiter = new FinishWaiter();
    waiter.partial();
    waiter.final();
    waiter.start(3000, 200);
    expect(await outcomeAfter(waiter, 210)).toBe("settled");
  });

  it("préfère la fin de session d'Azure, et s'arrête au délai maximal", async () => {
    vi.useFakeTimers();
    const stopped = new FinishWaiter();
    stopped.start(3000, 200);
    stopped.stopped();
    expect(await outcomeAfter(stopped, 0)).toBe("stopped");

    const silent = new FinishWaiter();
    silent.partial();
    silent.start(3000, 200);
    expect(await outcomeAfter(silent, 2990)).toBeNull();
    expect(await outcomeAfter(silent, 20)).toBe("timeout");
  });
});

describe("LiveAzureRecognizer (session qui ne s'ouvre pas)", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("abandonne après le délai d'ouverture, pour que Whisper prenne le relais", async () => {
    vi.useFakeTimers();
    // Connexion bloquée (politique de sécurité, réseau) : le jeton n'arrive jamais.
    vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
    const live = new LiveAzureRecognizer({ phrases: [], onText: () => undefined });
    let error: unknown = null;
    const done = live.finish(3000, 5000).catch((e: unknown) => {
      error = e;
    });
    await vi.advanceTimersByTimeAsync(4990);
    expect(error).toBeNull();
    await vi.advanceTimersByTimeAsync(20);
    await done;
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("Azure n'a pas pu ouvrir la session.");
  });
});
