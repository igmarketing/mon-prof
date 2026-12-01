import * as sdk from "microsoft-cognitiveservices-speech-sdk";
import type { VisemeCue } from "@/lib/speech/types";
import { alignWords, buildSsml } from "./ssml";

/** Unités de temps d'Azure : 100 ns. */
const TICKS_PER_MS = 10_000;

export interface SynthesizedSpeech {
  audio: Buffer;
  visemes: VisemeCue[];
  words: ReturnType<typeof alignWords>;
  durationMs: number;
}

export interface AzureSpeechConfig {
  key: string;
  region: string;
}

export function azureConfigFromEnv(): AzureSpeechConfig {
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  if (!key || !region) {
    throw new Error("AZURE_SPEECH_KEY et AZURE_SPEECH_REGION doivent être définis dans .env.");
  }
  return { key, region };
}

interface Collector {
  visemes: VisemeCue[];
  words: { t: number; d: number; text: string }[];
}

/**
 * Session de synthèse Azure (une connexion réutilisée pour toutes les phrases
 * d'un tour de parole). Les phrases sont synthétisées une à la fois, dans l'ordre.
 * La clé Azure reste sur le serveur.
 */
export class AzureTtsSession {
  private readonly synthesizer: sdk.SpeechSynthesizer;
  private collector: Collector | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(config: AzureSpeechConfig) {
    const speechConfig = sdk.SpeechConfig.fromSubscription(config.key, config.region);
    speechConfig.speechSynthesisOutputFormat =
      sdk.SpeechSynthesisOutputFormat.Audio24Khz48KBitRateMonoMp3;
    // Pas de sortie audio locale : on récupère les octets MP3.
    this.synthesizer = new sdk.SpeechSynthesizer(speechConfig, null);
    this.synthesizer.visemeReceived = (_sender, event) => {
      this.collector?.visemes.push({
        t: Math.round(event.audioOffset / TICKS_PER_MS),
        id: event.visemeId,
      });
    };
    this.synthesizer.wordBoundary = (_sender, event) => {
      if (event.boundaryType !== sdk.SpeechSynthesisBoundaryType.Word) {
        return;
      }
      this.collector?.words.push({
        t: Math.round(event.audioOffset / TICKS_PER_MS),
        d: Math.round(event.duration / TICKS_PER_MS),
        text: event.text,
      });
    };
  }

  synthesize(text: string, voice: string, ratePercent: number): Promise<SynthesizedSpeech> {
    const run = () => this.synthesizeNow(text, voice, ratePercent);
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private synthesizeNow(
    text: string,
    voice: string,
    ratePercent: number,
  ): Promise<SynthesizedSpeech> {
    const collector: Collector = { visemes: [], words: [] };
    this.collector = collector;
    const ssml = buildSsml(text, voice, ratePercent);

    return new Promise<SynthesizedSpeech>((resolve, reject) => {
      this.synthesizer.speakSsmlAsync(
        ssml,
        (result) => {
          this.collector = null;
          if (result.reason === sdk.ResultReason.SynthesizingAudioCompleted) {
            resolve({
              audio: Buffer.from(result.audioData),
              visemes: collector.visemes,
              words: alignWords(text, collector.words),
              durationMs: Math.round(result.audioDuration / TICKS_PER_MS),
            });
            return;
          }
          const details = sdk.CancellationDetails.fromResult(result);
          reject(
            new Error(
              `Synthèse Azure annulée (${sdk.CancellationErrorCode[details.ErrorCode]}) : ${details.errorDetails}`,
            ),
          );
        },
        (error) => {
          this.collector = null;
          reject(new Error(`Synthèse Azure : ${error}`));
        },
      );
    });
  }

  close(): void {
    this.synthesizer.close();
  }
}
