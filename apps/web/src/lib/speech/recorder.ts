import { StreamResampler } from "./resample";
import { concatSamples, SPEECH_SAMPLE_RATE } from "./wav";

export interface Recording {
  /** Échantillons mono à 16 kHz (-1 à 1), fin d'écoute comprise. */
  samples: Float32Array;
  /** Durée de l'appui, du début de l'écoute à la demande d'arrêt. */
  durationMs: number;
}

export interface RecordingOptions {
  /** Arrêt automatique (30 secondes par défaut). */
  maxMs?: number;
  onAutoStop?: () => void;
  /** Chaque morceau d'audio à 16 kHz, dès qu'il arrive (transcription en direct). */
  onChunk?: (samples: Float32Array) => void;
}

const PROCESSOR_NAME = "mon-prof-capture";

/**
 * Processeur audio (fil audio du navigateur) : envoie l'audio brut du micro
 * par paquets d'environ 20 ms.
 */
const PROCESSOR_SOURCE = `
class MonProfCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(1024);
    this.length = 0;
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) {
      for (let i = 0; i < channel.length; i++) {
        this.buffer[this.length++] = channel[i];
        if (this.length === this.buffer.length) {
          const full = this.buffer;
          this.port.postMessage(full, [full.buffer]);
          this.buffer = new Float32Array(1024);
          this.length = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor("${PROCESSOR_NAME}", MonProfCapture);
`;

/**
 * Micro de l'enfant : capte l'audio entre `start` et `stop`, 30 secondes maximum,
 * converti en 16 kHz mono (format de Whisper et d'Azure). Le micro reste ouvert
 * entre deux tours pour éviter un délai au démarrage.
 */
export class PushToTalkRecorder {
  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private node: AudioWorkletNode | null = null;
  private resampler: StreamResampler | null = null;
  private opening: Promise<void> | null = null;
  private chunks: Float32Array[] = [];
  private onChunk: ((samples: Float32Array) => void) | null = null;
  private active = false;
  private startedAt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  get recording(): boolean {
    return this.active;
  }

  /** Durée écoulée depuis le début de l'écoute (0 si rien n'est en cours). */
  get elapsedMs(): number {
    return this.active ? performance.now() - this.startedAt : 0;
  }

  async start(options: RecordingOptions = {}): Promise<void> {
    if (this.active) {
      return;
    }
    if (this.opening === null) {
      this.opening = this.open().catch((error: unknown) => {
        this.opening = null;
        this.release();
        throw error;
      });
    }
    await this.opening;
    const context = this.context;
    if (context === null || this.resampler === null) {
      throw new Error("Micro indisponible.");
    }
    if (context.state === "suspended") {
      await context.resume();
    }
    this.resampler.reset();
    this.chunks = [];
    this.onChunk = options.onChunk ?? null;
    this.active = true;
    this.startedAt = performance.now();
    const onAutoStop = options.onAutoStop;
    this.timer = setTimeout(() => onAutoStop?.(), options.maxMs ?? 30_000);
  }

  /**
   * Arrête l'écoute après `tailMs` (l'enfant relâche souvent le bouton pendant
   * sa dernière syllabe). `null` si rien n'était en cours ou si l'audio est vide.
   */
  async stop(tailMs = 0): Promise<Recording | null> {
    this.clearTimer();
    if (!this.active) {
      return null;
    }
    const durationMs = performance.now() - this.startedAt;
    if (tailMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, tailMs));
    }
    this.active = false;
    this.onChunk = null;
    const samples = concatSamples(this.chunks);
    this.chunks = [];
    return samples.length > 0 ? { samples, durationMs } : null;
  }

  /** Abandonne l'écoute en cours (appui accidentel), sans rien garder. */
  cancel(): void {
    this.clearTimer();
    this.active = false;
    this.onChunk = null;
    this.chunks = [];
  }

  dispose(): void {
    this.cancel();
    this.release();
    this.opening = null;
  }

  private async open(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const context = new AudioContext();
    this.context = context;
    const url = URL.createObjectURL(new Blob([PROCESSOR_SOURCE], { type: "text/javascript" }));
    try {
      await context.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    this.source = context.createMediaStreamSource(this.stream);
    // Aucune sortie : le processeur ne fait qu'écouter, rien ne joue dans les écouteurs.
    this.node = new AudioWorkletNode(context, PROCESSOR_NAME, { numberOfInputs: 1, numberOfOutputs: 0 });
    this.node.port.onmessage = (event: MessageEvent<Float32Array>) => this.receive(event.data);
    this.source.connect(this.node);
    this.resampler = new StreamResampler(context.sampleRate, SPEECH_SAMPLE_RATE);
  }

  private receive(raw: Float32Array): void {
    if (!this.active || this.resampler === null) {
      return;
    }
    const samples = this.resampler.push(raw);
    if (samples.length > 0) {
      this.chunks.push(samples);
      this.onChunk?.(samples);
    }
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private release(): void {
    if (this.node !== null) {
      this.node.port.onmessage = null;
      this.node.disconnect();
    }
    this.source?.disconnect();
    void this.context?.close().catch(() => undefined);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.node = null;
    this.source = null;
    this.context = null;
    this.stream = null;
    this.resampler = null;
  }
}
