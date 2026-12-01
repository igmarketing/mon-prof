import { SampleRing, StreamResampler } from "./resample";
import { concatSamples, samplesForMs, SPEECH_SAMPLE_RATE } from "./wav";

export interface Recording {
  /** Échantillons mono à 16 kHz (-1 à 1), pré-écoute et fin d'écoute comprises. */
  samples: Float32Array;
  /** Durée de l'appui, du début de l'écoute à la demande d'arrêt. */
  durationMs: number;
}

export interface RecordingOptions {
  /** Arrêt automatique (30 secondes par défaut). */
  maxMs?: number;
  onAutoStop?: () => void;
  /** Audio gardé d'avant l'appui, ajouté au début (voir `PRE_ROLL_MAX_MS`). */
  preRollMs?: number;
  /** Chaque morceau d'audio à 16 kHz, dès qu'il arrive (transcription en direct). */
  onChunk?: (samples: Float32Array) => void;
}

/** Ce que le navigateur a réellement ouvert, pour le diagnostic. */
export interface MicInfo {
  label: string;
  /** Fréquence du micro selon le navigateur (8 000 = qualité téléphone), si connue. */
  deviceSampleRate: number | null;
  /** Fréquence du traitement audio : 16 000 si le navigateur ré-échantillonne lui-même. */
  contextSampleRate: number;
  echoCancellation: boolean | null;
  noiseSuppression: boolean | null;
  autoGainControl: boolean | null;
}

/** Durée maximale de pré-écoute gardée en mémoire (jamais envoyée sans appui). */
export const PRE_ROLL_MAX_MS = 400;

const PROCESSOR_NAME = "mon-prof-capture";

/**
 * Processeur audio (fil audio du navigateur) : envoie l'audio brut du micro
 * par paquets d'environ 20 ms.
 */
const PROCESSOR_SOURCE = `
class MonProfCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = Math.max(128, Math.round(sampleRate / 50));
    this.buffer = new Float32Array(this.size);
    this.length = 0;
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) {
      for (let i = 0; i < channel.length; i++) {
        this.buffer[this.length++] = channel[i];
        if (this.length === this.size) {
          const full = this.buffer;
          this.port.postMessage(full, [full.buffer]);
          this.buffer = new Float32Array(this.size);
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
 * Crée le contexte audio à 16 kHz pour que le navigateur ré-échantillonne
 * lui-même (meilleure qualité). Firefox refuse de brancher un micro sur un
 * contexte à une autre fréquence : on reprend alors la fréquence du micro.
 */
function createSource(stream: MediaStream): { context: AudioContext; source: MediaStreamAudioSourceNode } {
  try {
    const context = new AudioContext({ sampleRate: SPEECH_SAMPLE_RATE });
    try {
      return { context, source: context.createMediaStreamSource(stream) };
    } catch (error) {
      void context.close().catch(() => undefined);
      throw error;
    }
  } catch {
    const context = new AudioContext();
    return { context, source: context.createMediaStreamSource(stream) };
  }
}

/**
 * Micro de l'enfant : capte l'audio entre `start` et `stop`, 30 secondes maximum,
 * converti en 16 kHz mono (format de Whisper et d'Azure).
 *
 * Le micro reste ouvert entre deux tours (aucun délai au démarrage) et garde
 * en mémoire les dernières 0,4 s : l'enfant commence souvent à parler en
 * appuyant. Cet audio reste dans le navigateur et n'est envoyé qu'après un appui.
 *
 * Par défaut, pas de filtre de bruit ni de gain automatique du navigateur :
 * ils retirent des indices dont la reconnaissance a besoin. L'annulation
 * d'écho reste active (voix du prof dans les haut-parleurs du portable).
 */
export class PushToTalkRecorder {
  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private node: AudioWorkletNode | null = null;
  private resampler: StreamResampler | null = null;
  private readonly ring = new SampleRing(samplesForMs(PRE_ROLL_MAX_MS));
  private opening: Promise<void> | null = null;
  private chunks: Float32Array[] = [];
  private onChunk: ((samples: Float32Array) => void) | null = null;
  private active = false;
  private startedAt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private processing: boolean;
  private micInfo: MicInfo | null = null;

  /** `processing` : filtre de bruit et gain automatique du navigateur. */
  constructor(options: { processing?: boolean } = {}) {
    this.processing = options.processing ?? false;
  }

  get recording(): boolean {
    return this.active;
  }

  /** Durée écoulée depuis le début de l'écoute (0 si rien n'est en cours). */
  get elapsedMs(): number {
    return this.active ? performance.now() - this.startedAt : 0;
  }

  /** Micro ouvert, réglages réellement appliqués (`null` avant l'ouverture). */
  get info(): MicInfo | null {
    return this.micInfo;
  }

  /**
   * Ouvre le micro à l'avance (permission déjà accordée), pour que le premier
   * appui ne coupe pas le début. Sans effet si le micro est déjà ouvert.
   */
  warmUp(): void {
    this.ensureOpen().catch(() => undefined);
  }

  /** Active ou non le traitement du navigateur ; le micro est rouvert au besoin. */
  setProcessing(enabled: boolean): void {
    if (enabled === this.processing) {
      return;
    }
    this.processing = enabled;
    if (this.opening !== null && !this.active) {
      this.release();
      this.opening = null;
      this.warmUp();
    }
  }

  async start(options: RecordingOptions = {}): Promise<void> {
    if (this.active) {
      return;
    }
    await this.ensureOpen();
    const context = this.context;
    if (context === null) {
      throw new Error("Micro indisponible.");
    }
    if (context.state === "suspended") {
      await context.resume();
    }
    const preRoll = this.ring.latest(
      samplesForMs(Math.max(0, Math.min(options.preRollMs ?? 0, PRE_ROLL_MAX_MS))),
    );
    this.chunks = preRoll.length > 0 ? [preRoll] : [];
    this.onChunk = options.onChunk ?? null;
    this.active = true;
    this.startedAt = performance.now();
    if (preRoll.length > 0) {
      this.onChunk?.(preRoll);
    }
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

  private ensureOpen(): Promise<void> {
    if (this.opening === null) {
      this.opening = this.open().catch((error: unknown) => {
        this.opening = null;
        this.release();
        throw error;
      });
    }
    return this.opening;
  }

  private async open(): Promise<void> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: this.processing,
        autoGainControl: this.processing,
      },
    });
    this.stream = stream;
    const { context, source } = createSource(stream);
    this.context = context;
    this.source = source;
    const url = URL.createObjectURL(new Blob([PROCESSOR_SOURCE], { type: "text/javascript" }));
    try {
      await context.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    // Aucune sortie : le processeur ne fait qu'écouter, rien ne joue dans les écouteurs.
    this.node = new AudioWorkletNode(context, PROCESSOR_NAME, { numberOfInputs: 1, numberOfOutputs: 0 });
    this.node.port.onmessage = (event: MessageEvent<Float32Array>) => this.receive(event.data);
    source.connect(this.node);
    this.resampler = new StreamResampler(context.sampleRate, SPEECH_SAMPLE_RATE);
    this.ring.clear();
    const track = stream.getAudioTracks()[0];
    const settings = track?.getSettings() ?? {};
    this.micInfo = {
      label: track?.label ?? "",
      deviceSampleRate: settings.sampleRate ?? null,
      contextSampleRate: context.sampleRate,
      echoCancellation: typeof settings.echoCancellation === "boolean" ? settings.echoCancellation : null,
      noiseSuppression: settings.noiseSuppression ?? null,
      autoGainControl: settings.autoGainControl ?? null,
    };
  }

  private receive(raw: Float32Array): void {
    if (this.resampler === null) {
      return;
    }
    const samples = this.resampler.push(raw);
    if (samples.length === 0) {
      return;
    }
    this.ring.push(samples);
    if (this.active) {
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
    this.micInfo = null;
    this.ring.clear();
  }
}
