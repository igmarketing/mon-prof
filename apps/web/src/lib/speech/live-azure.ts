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
/**
 * Délai maximal pour confirmer la fin de la phrase après le relâchement. Au-delà, on garde
 * le texte déjà reconnu (morceau en cours compris) ; sans aucun texte, Whisper prend le relais.
 */
const FINISH_TIMEOUT_MS = 3_000;
/**
 * Après le relâchement, un résultat final d'Azure suivi de ce délai sans nouveau mot suffit :
 * pour une phrase longue (avec des pauses), Azure n'envoie pas toujours « fin de session »,
 * et on attendait pour rien (essais du 1er décembre 2026 : texte complet en 0,38 s, puis 8 s d'attente).
 */
const SETTLE_MS = 200;
/**
 * Délai maximal pour ouvrir la session Azure, compté au relâchement. Si la connexion est
 * bloquée (réseau, politique de sécurité), Whisper prend le relais au lieu d'attendre sans fin.
 */
const OPEN_TIMEOUT_MS = 5_000;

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

export type FinishOutcome = "stopped" | "settled" | "timeout";

/**
 * Décide quand la phrase est finie, après le relâchement : à la fin de session d'Azure, ou dès
 * qu'un résultat final est suivi de `settleMs` sans nouveau mot, ou au bout du délai maximal.
 */
export class FinishWaiter {
  readonly outcome: Promise<FinishOutcome>;
  private resolve: (outcome: FinishOutcome) => void = () => undefined;
  private finishing = false;
  private settleMs = SETTLE_MS;
  private hasFinal = false;
  private pendingPartial = false;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  private timeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private done = false;

  constructor() {
    this.outcome = new Promise((resolve) => {
      this.resolve = resolve;
    });
  }

  /** Tout l'audio est envoyé (silence de fin compris) : on attend la fin. */
  start(timeoutMs = FINISH_TIMEOUT_MS, settleMs = SETTLE_MS): void {
    if (this.done) {
      return;
    }
    this.finishing = true;
    this.settleMs = settleMs;
    this.timeoutTimer = setTimeout(() => this.end("timeout"), timeoutMs);
    // L'enfant s'était déjà tu avant de relâcher : le dernier résultat est final.
    if (this.hasFinal && !this.pendingPartial) {
      this.scheduleSettle();
    }
  }

  /** Mot en cours (`recognizing`). */
  partial(): void {
    this.pendingPartial = true;
    if (this.settleTimer !== null) {
      clearTimeout(this.settleTimer);
      this.settleTimer = null;
    }
  }

  /** Résultat final d'un morceau (`recognized`). */
  final(): void {
    this.hasFinal = true;
    this.pendingPartial = false;
    if (this.finishing) {
      this.scheduleSettle();
    }
  }

  /** Fin de session, annulation, erreur ou fermeture. */
  stopped(): void {
    this.end("stopped");
  }

  private scheduleSettle(): void {
    if (this.settleTimer !== null) {
      clearTimeout(this.settleTimer);
    }
    this.settleTimer = setTimeout(() => this.end("settled"), this.settleMs);
  }

  private end(outcome: FinishOutcome): void {
    if (this.done) {
      return;
    }
    this.done = true;
    if (this.settleTimer !== null) {
      clearTimeout(this.settleTimer);
    }
    if (this.timeoutTimer !== null) {
      clearTimeout(this.timeoutTimer);
    }
    this.resolve(outcome);
  }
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
  /** Morceau en cours, pas encore confirmé par Azure. */
  private partialText = "";
  private readonly waiter = new FinishWaiter();
  private pending: Int16Array[] = [];
  private stream: SpeechSdk.PushAudioInputStream | null = null;
  private recognizer: SpeechSdk.SpeechRecognizer | null = null;
  private failure: Error | null = null;
  private closed = false;
  private readonly ready: Promise<void>;

  /** Ouvre la session tout de suite ; l'audio reçu entre-temps est gardé en attente. */
  constructor(options: LiveAzureOptions) {
    this.options = options;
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
  async finish(timeoutMs = FINISH_TIMEOUT_MS, openTimeoutMs = OPEN_TIMEOUT_MS): Promise<string> {
    let openTimer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      this.ready,
      new Promise<void>((resolve) => {
        openTimer = setTimeout(() => {
          this.fail(new Error("Azure n'a pas pu ouvrir la session."));
          resolve();
        }, openTimeoutMs);
      }),
    ]);
    clearTimeout(openTimer);
    const stream = this.stream;
    if (this.failure !== null || stream === null || this.closed) {
      this.close();
      throw this.failure ?? new Error("Session Azure fermée.");
    }
    stream.write(toArrayBuffer(new Int16Array(samplesForMs(END_SILENCE_MS))));
    stream.close();
    this.waiter.start(timeoutMs);
    const outcome = await this.waiter.outcome;
    const partial = this.partialText;
    this.close();
    if (this.failure !== null) {
      throw this.failure;
    }
    if (outcome === "timeout") {
      // Mieux vaut le texte presque complet d'Azure que d'attendre Whisper.
      const text = joinTranscript(this.parts, partial);
      if (text === "") {
        throw new Error("Azure n'a pas répondu à temps.");
      }
      return text;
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
      this.partialText = event.result.text;
      this.waiter.partial();
      if (!this.closed) {
        this.options.onText(joinTranscript(this.parts, event.result.text));
      }
    };
    recognizer.recognized = (_sender, event) => {
      if (event.result.reason === sdk.ResultReason.RecognizedSpeech && event.result.text) {
        this.parts.push(event.result.text);
      }
      this.partialText = "";
      this.waiter.final();
      if (!this.closed) {
        this.options.onText(joinTranscript(this.parts));
      }
    };
    recognizer.canceled = (_sender, event) => {
      if (event.reason === sdk.CancellationReason.Error) {
        this.fail(new Error(`Azure : ${event.errorDetails}`));
      }
      this.waiter.stopped();
    };
    recognizer.sessionStopped = () => this.waiter.stopped();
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
    this.waiter.stopped();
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
    this.waiter.stopped();
  }
}
