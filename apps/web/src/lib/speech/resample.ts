/**
 * Ré-échantillonnage en continu (ex. 48 kHz → 16 kHz) pour l'audio du micro,
 * morceau par morceau. Chaque échantillon de sortie est la moyenne des
 * échantillons d'entrée qu'il couvre : simple, et suffisant pour la parole.
 */
export class StreamResampler {
  /** Nombre d'échantillons d'entrée par échantillon de sortie. */
  private readonly step: number;
  /** Position (en échantillons d'entrée) de la prochaine frontière de sortie. */
  private next: number;
  private consumed = 0;
  private sum = 0;
  private count = 0;
  private last = 0;

  constructor(inputRate: number, outputRate: number) {
    if (!(inputRate > 0) || !(outputRate > 0)) {
      throw new Error("Fréquences d'échantillonnage invalides.");
    }
    this.step = inputRate / outputRate;
    this.next = this.step;
  }

  /** Repart de zéro (nouvel enregistrement). */
  reset(): void {
    this.next = this.step;
    this.consumed = 0;
    this.sum = 0;
    this.count = 0;
    this.last = 0;
  }

  push(input: Float32Array): Float32Array {
    const out = new Float32Array(Math.ceil(input.length / this.step) + 2);
    let written = 0;
    for (let i = 0; i < input.length; i++) {
      const sample = input[i] ?? 0;
      this.sum += sample;
      this.count += 1;
      this.consumed += 1;
      while (this.consumed >= this.next) {
        // Sur-échantillonnage (entrée plus lente) : on répète le dernier échantillon.
        const value = this.count > 0 ? this.sum / this.count : this.last;
        if (written === out.length) {
          break;
        }
        out[written++] = value;
        this.last = value;
        this.sum = 0;
        this.count = 0;
        this.next += this.step;
      }
    }
    return out.subarray(0, written);
  }
}
