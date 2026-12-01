/**
 * Ré-échantillonnage en continu (ex. 48 kHz → 16 kHz) de l'audio du micro,
 * morceau par morceau, avec un filtre passe-bas (sinus cardinal fenêtré de
 * Blackman). Sans ce filtre, les aigus au-dessus de 8 kHz (les « s », les « ch »)
 * se replient dans la parole et la brouillent.
 *
 * Sert de secours : quand le navigateur accepte un contexte audio à 16 kHz
 * (Chrome, Edge, Safari), c'est lui qui ré-échantillonne et ce filtre ne fait rien.
 */
export class StreamResampler {
  /** Nombre d'échantillons d'entrée par échantillon de sortie. */
  private readonly ratio: number;
  /** Fréquence de coupure, en cycles par échantillon d'entrée. */
  private readonly cutoff: number;
  /** Demi-largeur du filtre, en échantillons d'entrée. */
  private readonly half: number;
  private readonly passthrough: boolean;
  /** Échantillons d'entrée gardés ; `buffer[0]` a l'indice absolu `bufferStart`. */
  private buffer = new Float32Array(0);
  private bufferStart = 0;
  private received = 0;
  /** Position (indice absolu d'entrée, fractionnaire) du prochain échantillon de sortie. */
  private position = 0;

  constructor(inputRate: number, outputRate: number) {
    if (!(inputRate > 0) || !(outputRate > 0)) {
      throw new Error("Fréquences d'échantillonnage invalides.");
    }
    this.ratio = inputRate / outputRate;
    this.passthrough = inputRate === outputRate;
    // Un peu sous la moitié de la fréquence de sortie, pour laisser la place à la pente du filtre.
    this.cutoff = 0.45 / Math.max(1, this.ratio);
    this.half = Math.ceil(8 / (2 * this.cutoff));
  }

  /** Repart de zéro (nouveau flux). */
  reset(): void {
    this.buffer = new Float32Array(0);
    this.bufferStart = 0;
    this.received = 0;
    this.position = 0;
  }

  push(input: Float32Array): Float32Array {
    if (this.passthrough) {
      return input.slice();
    }
    const joined = new Float32Array(this.buffer.length + input.length);
    joined.set(this.buffer);
    joined.set(input, this.buffer.length);
    this.buffer = joined;
    this.received += input.length;

    const out: number[] = [];
    // On attend d'avoir tous les échantillons couverts par le filtre (délai d'environ 1 ms).
    while (this.position + this.half <= this.received - 1) {
      out.push(this.sampleAt(this.position));
      this.position += this.ratio;
    }
    // On oublie ce qui ne servira plus.
    const keepFrom = Math.max(this.bufferStart, Math.floor(this.position - this.half) - 1);
    if (keepFrom > this.bufferStart) {
      this.buffer = this.buffer.slice(keepFrom - this.bufferStart);
      this.bufferStart = keepFrom;
    }
    return Float32Array.from(out);
  }

  private sampleAt(center: number): number {
    const first = Math.ceil(center - this.half);
    const last = Math.floor(center + this.half);
    const a = 2 * this.cutoff;
    let sum = 0;
    let weights = 0;
    for (let n = first; n <= last; n++) {
      const x = n - center;
      const ax = Math.PI * a * x;
      const sinc = x === 0 ? 1 : Math.sin(ax) / ax;
      const r = x / this.half;
      const window = 0.42 + 0.5 * Math.cos(Math.PI * r) + 0.08 * Math.cos(2 * Math.PI * r);
      const weight = sinc * window;
      const index = n - this.bufferStart;
      // Avant le début du flux : silence.
      sum += weight * (index >= 0 ? (this.buffer[index] ?? 0) : 0);
      weights += weight;
    }
    return weights === 0 ? 0 : sum / weights;
  }
}

/**
 * Garde les derniers échantillons reçus (pré-écoute) : quand l'enfant appuie,
 * on y reprend ce qu'il a commencé à dire juste avant.
 */
export class SampleRing {
  private readonly data: Float32Array;
  private next = 0;
  private filled = 0;

  constructor(capacity: number) {
    this.data = new Float32Array(Math.max(1, Math.floor(capacity)));
  }

  push(samples: Float32Array): void {
    const capacity = this.data.length;
    const source = samples.length > capacity ? samples.subarray(samples.length - capacity) : samples;
    const firstPart = Math.min(source.length, capacity - this.next);
    this.data.set(source.subarray(0, firstPart), this.next);
    this.data.set(source.subarray(firstPart), 0);
    this.next = (this.next + source.length) % capacity;
    this.filled = Math.min(capacity, this.filled + source.length);
  }

  /** Les `count` derniers échantillons, dans l'ordre. */
  latest(count: number): Float32Array {
    const n = Math.max(0, Math.min(Math.floor(count), this.filled));
    const out = new Float32Array(n);
    const capacity = this.data.length;
    const start = (this.next - n + capacity) % capacity;
    const firstPart = Math.min(n, capacity - start);
    out.set(this.data.subarray(start, start + firstPart));
    out.set(this.data.subarray(0, n - firstPart), firstPart);
    return out;
  }

  clear(): void {
    this.next = 0;
    this.filled = 0;
  }
}
