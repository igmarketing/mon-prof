import type * as SpeechSdk from "microsoft-cognitiveservices-speech-sdk";
import { z } from "zod";
import { END_SILENCE_MS, floatToPcm16, samplesForMs, SPEECH_SAMPLE_RATE } from "./wav";

/**
 * Reconnaissance Azure fr-CA en direct, dans le navigateur : l'audio part vers
 * Azure pendant que l'enfant parle, et le texte s'affiche au fur et à mesure.
 * Au relâchement, il ne reste qu'à confirmer la fin de la phrase.
 * Le navigateur reçoit seulement un jeton de 10 minutes ; la clé reste sur le serveur.
 */

type Sdk = typeof SpeechSdk;

const tokenSchema = z.object({
  token: z.string().min(1),
  region: z.string().regex(/^[a-z0-9]+$/),
  expiresInMs: z.number().int().positive(),
});

interface CachedToken {
  token: string;
  region: string;
  expiresAt: number;
}

/** Marge avant l'expiration du jeton : on en demande un neuf. */
const TOKEN_MARGIN_MS = 60_000;
/** Délai maximal pour confirmer la fin de la phrase après le relâchement. */
const FINISH_TIMEOUT_MS = 8_000;

let sdkPromise: Promise<Sdk> | null = null;
let tokenPromise: Promise<CachedToken> | null = null;
let tokenExpiresAt = 0;

function loadSdk(): Promise<Sdk> {
  sdkPromise ??= import("microsoft-cognitiveservices-speech-sdk").catch((error: unknown) => {
    sdkPromise = null;
    throw error;
  });
  return sdkPromise;
}

async function fetchToken(): Promise<CachedToken> {
  const response = await fetch("/api/proto/speech-token", { method: "POST" });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = z.object({ error: z.string() }).safeParse(data);
    throw new Error(message.success ? message.data.error : `Jeton Azure indisponible (${response.status}).`);
  }
  const parsed = tokenSchema.parse(data);
  return { token: parsed.token, region: parsed.region, expiresAt: Date.now() + parsed.expiresInMs };
}

function getToken(): Promise<CachedToken> {
  if (tokenPromise === null || Date.now() > tokenExpiresAt - TOKEN_MARGIN_MS) {
    // Pendant la demande, le jeton en cours de route est considéré comme valide.
    tokenExpiresAt = Number.POSITIVE_INFINITY;
    tokenPromise = fetchToken().then(
      (token) => {
        tokenExpiresAt = token.expiresAt;
        return token;
      },
      (error: unknown) => {
        tokenPromise = null;
        tokenExpiresAt = 0;
        throw error;
      },
    );
  }
  return tokenPromise;
}

/** Prépare le SDK et un jeton à l'avance, pour que le premier appui soit rapide. */
export function preloadLiveAzure(): void {
  loadSdk().catch(() => undefined);
  getToken().catch(() => undefined);
}

/** Texte affiché : morceaux confirmés + morceau en cours. */
export function joinTranscript(parts: readonly string[], partial = ""): string {
  return [...parts, partial]
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .join(" ");
}

function toArrayBuffer(pcm: Int16Array): ArrayBuffer {
  return pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength) as ArrayBuffer;
}

export interface LiveAzureOptions {
  /** Mots attendus (ex. la question du prof), pour aider la reconnaissance. */
  phrases: readonly string[];
  /** Texte reconnu jusqu'ici, à chaque nouveau mot. */
  onText: (text: string) => void;
}

export class LiveAzureRecognizer {
  private readonly options: LiveAzureOptions;
  private readonly parts: string[] = [];
  private pending: Int16Array[] = [];
  private stream: SpeechSdk.PushAudioInputStream | null = null;
  private recognizer: SpeechSdk.SpeechRecognizer | null = null;
  private failure: Error | null = null;
  private closed = false;
  private resolveStopped: () => void = () => undefined;
  private readonly stopped: Promise<void>;
  private readonly ready: Promise<void>;

  /** Ouvre la session tout de suite ; l'audio reçu entre-temps est gardé en attente. */
  constructor(options: LiveAzureOptions) {
    this.options = options;
    this.stopped = new Promise((resolve) => {
      this.resolveStopped = resolve;
    });
    this.ready = this.open().catch((error: unknown) => this.fail(error));
  }

  /** Audio à 16 kHz (-1 à 1), dans l'ordre. */
  write(samples: Float32Array): void {
    if (this.closed || this.failure !== null) {
      return;
    }
    const pcm = floatToPcm16(samples);
    if (this.stream !== null) {
      this.stream.write(toArrayBuffer(pcm));
    } else {
      this.pending.push(pcm);
    }
  }

  /** Fin de la parole : on confirme le dernier morceau et on rend le texte complet. */
  async finish(timeoutMs = FINISH_TIMEOUT_MS): Promise<string> {
    await this.ready;
    const stream = this.stream;
    if (this.failure !== null || stream === null || this.closed) {
      this.close();
      throw this.failure ?? new Error("Session Azure fermée.");
    }
    stream.write(toArrayBuffer(new Int16Array(samplesForMs(END_SILENCE_MS))));
    stream.close();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timedOut = await Promise.race([
      this.stopped.then(() => false),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(true), timeoutMs);
      }),
    ]);
    if (timer !== null) {
      clearTimeout(timer);
    }
    this.close();
    if (this.failure !== null) {
      throw this.failure;
    }
    if (timedOut) {
      throw new Error("Azure n'a pas répondu à temps.");
    }
    return joinTranscript(this.parts);
  }

  /** Abandon (appui accidentel, page fermée) : rien n'est rendu. */
  abort(): void {
    this.close();
  }

  private async open(): Promise<void> {
    const [sdk, token] = await Promise.all([loadSdk(), getToken()]);
    if (this.closed) {
      return;
    }
    const speechConfig = sdk.SpeechConfig.fromAuthorizationToken(token.token, token.region);
    speechConfig.speechRecognitionLanguage = "fr-CA";
    const stream = sdk.AudioInputStream.createPushStream(
      sdk.AudioStreamFormat.getWaveFormatPCM(SPEECH_SAMPLE_RATE, 16, 1),
    );
    const recognizer = new sdk.SpeechRecognizer(speechConfig, sdk.AudioConfig.fromStreamInput(stream));
    if (this.options.phrases.length > 0) {
      const list = sdk.PhraseListGrammar.fromRecognizer(recognizer);
      for (const phrase of this.options.phrases) {
        list.addPhrase(phrase);
      }
    }
    recognizer.recognizing = (_sender, event) => {
      if (!this.closed) {
        this.options.onText(joinTranscript(this.parts, event.result.text));
      }
    };
    recognizer.recognized = (_sender, event) => {
      if (event.result.reason === sdk.ResultReason.RecognizedSpeech && event.result.text) {
        this.parts.push(event.result.text);
      }
      if (!this.closed) {
        this.options.onText(joinTranscript(this.parts));
      }
    };
    recognizer.canceled = (_sender, event) => {
      if (event.reason === sdk.CancellationReason.Error) {
        this.fail(new Error(`Azure : ${event.errorDetails}`));
      }
      this.resolveStopped();
    };
    recognizer.sessionStopped = () => this.resolveStopped();
    this.stream = stream;
    this.recognizer = recognizer;
    for (const pcm of this.pending) {
      stream.write(toArrayBuffer(pcm));
    }
    this.pending = [];
    await new Promise<void>((resolve, reject) => {
      recognizer.startContinuousRecognitionAsync(resolve, (error) => reject(new Error(`Azure : ${error}`)));
    });
  }

  private fail(error: unknown): void {
    this.failure ??= error instanceof Error ? error : new Error(String(error));
    this.resolveStopped();
  }

  private close(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.pending = [];
    const recognizer = this.recognizer;
    this.recognizer = null;
    if (recognizer !== null) {
      recognizer.stopContinuousRecognitionAsync(
        () => recognizer.close(),
        () => recognizer.close(),
      );
    }
    this.resolveStopped();
  }
}
