import { type MouthFrame, visemeAt, wordIndexAt } from "@/lib/avatar/lip-sync";
import type { SpokenSentence } from "./types";

export interface SpeechPlayerEvents {
  onSentenceStart?: (sentence: SpokenSentence) => void;
  onIdle?: () => void;
}

interface Playing {
  sentence: SpokenSentence;
  audio: HTMLAudioElement;
  url: string;
  analyser: AnalyserNode | null;
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Joue les phrases du prof l'une après l'autre et expose, à chaque instant,
 * la forme de bouche (visèmes Azure, ou volume en repli) et le mot en cours.
 * Le temps vient de `audio.currentTime` (temps du média) : il reste juste
 * même quand la lecture est ralentie (voix HD).
 */
export class SpeechPlayer {
  private queue: SpokenSentence[] = [];
  private current: Playing | null = null;
  private context: AudioContext | null = null;
  private readonly samples = new Float32Array(1024);

  constructor(private readonly events: SpeechPlayerEvents = {}) {}

  /** À appeler pendant un geste de l'utilisateur (clic, touche) pour autoriser l'audio. */
  unlock(): void {
    if (this.context === null) {
      this.context = new AudioContext();
    }
    if (this.context.state === "suspended") {
      void this.context.resume();
    }
  }

  get speaking(): boolean {
    return this.current !== null;
  }

  enqueue(sentence: SpokenSentence): void {
    this.queue.push(sentence);
    if (this.current === null) {
      this.playNext();
    }
  }

  /** Coupe la parole (ex. l'enfant appuie sur le micro). */
  stop(): void {
    this.queue = [];
    if (this.current !== null) {
      this.current.audio.pause();
      this.release(this.current);
      this.current = null;
      this.events.onIdle?.();
    }
  }

  currentSentence(): SpokenSentence | null {
    return this.current?.sentence ?? null;
  }

  currentWordIndex(): number {
    if (this.current === null) {
      return -1;
    }
    return wordIndexAt(this.current.sentence.words, this.current.audio.currentTime * 1000);
  }

  /** Visème en cours (ou volume, sans visèmes), ou `null` quand le prof se tait. */
  mouth(): MouthFrame | null {
    const playing = this.current;
    if (playing === null || playing.audio.paused) {
      return null;
    }
    if (playing.sentence.visemes.length > 0) {
      return { kind: "viseme", id: visemeAt(playing.sentence.visemes, playing.audio.currentTime * 1000) };
    }
    if (playing.analyser !== null) {
      playing.analyser.getFloatTimeDomainData(this.samples);
      let sum = 0;
      for (const v of this.samples) {
        sum += v * v;
      }
      return { kind: "volume", level: Math.sqrt(sum / this.samples.length) };
    }
    return null;
  }

  private playNext(): void {
    const sentence = this.queue.shift();
    if (sentence === undefined) {
      this.current = null;
      this.events.onIdle?.();
      return;
    }
    const blob = new Blob([base64ToBytes(sentence.audioBase64)], { type: sentence.mime });
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.preservesPitch = true;
    audio.playbackRate = sentence.playbackRate;

    // Sans visèmes (voix de secours) : la bouche suit le volume de l'audio.
    let analyser: AnalyserNode | null = null;
    if (sentence.visemes.length === 0 && this.context !== null) {
      analyser = this.context.createAnalyser();
      analyser.fftSize = 1024;
      this.context.createMediaElementSource(audio).connect(analyser);
      analyser.connect(this.context.destination);
    }

    const playing: Playing = { sentence, audio, url, analyser };
    this.current = playing;
    const next = () => {
      if (this.current !== playing) {
        return;
      }
      this.release(playing);
      this.playNext();
    };
    audio.addEventListener("ended", next, { once: true });
    audio.addEventListener("error", next, { once: true });
    this.events.onSentenceStart?.(sentence);
    audio.play().catch(next);
  }

  private release(playing: Playing): void {
    playing.analyser?.disconnect();
    URL.revokeObjectURL(playing.url);
  }
}
