import * as sdk from "microsoft-cognitiveservices-speech-sdk";
import type { AzureSpeechConfig } from "./azure-tts";

export interface AzureRecognition {
  text: string;
  processingMs: number;
}

/**
 * Reconnaissance vocale Azure en français du Québec (fr-CA), à partir d'un WAV
 * PCM 16 kHz mono. `phrases` : mots attendus, pour aider la reconnaissance.
 * L'audio n'est ni conservé ni journalisé par Mon Prof.
 */
export function recognizeWithAzure(
  config: AzureSpeechConfig,
  wav: Buffer,
  phrases: readonly string[] = [],
): Promise<AzureRecognition> {
  const speechConfig = sdk.SpeechConfig.fromSubscription(config.key, config.region);
  speechConfig.speechRecognitionLanguage = "fr-CA";
  const audioConfig = sdk.AudioConfig.fromWavFileInput(wav);
  const recognizer = new sdk.SpeechRecognizer(speechConfig, audioConfig);
  if (phrases.length > 0) {
    const list = sdk.PhraseListGrammar.fromRecognizer(recognizer);
    for (const phrase of phrases) {
      list.addPhrase(phrase);
    }
  }

  const started = performance.now();
  const parts: string[] = [];
  return new Promise<AzureRecognition>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) {
        return;
      }
      settled = true;
      recognizer.stopContinuousRecognitionAsync(
        () => recognizer.close(),
        () => recognizer.close(),
      );
      if (error !== undefined) {
        reject(error);
      } else {
        resolve({ text: parts.join(" ").trim(), processingMs: performance.now() - started });
      }
    };
    recognizer.recognized = (_sender, event) => {
      if (event.result.reason === sdk.ResultReason.RecognizedSpeech && event.result.text) {
        parts.push(event.result.text);
      }
    };
    recognizer.canceled = (_sender, event) => {
      if (event.reason === sdk.CancellationReason.EndOfStream) {
        finish();
      } else {
        finish(new Error(`Reconnaissance Azure annulée : ${event.errorDetails}`));
      }
    };
    recognizer.sessionStopped = () => finish();
    recognizer.startContinuousRecognitionAsync(
      () => undefined,
      (error) => finish(new Error(`Reconnaissance Azure : ${error}`)),
    );
  });
}

/** Mots utiles d'un texte (indice) pour la liste de phrases d'Azure. */
export function phrasesFromHint(hint: string, max = 40): string[] {
  const words = hint
    .toLocaleLowerCase("fr-CA")
    .split(/[^\p{L}\p{N}'’-]+/u)
    .map((w) => w.replace(/^['’-]+|['’-]+$/g, ""))
    .filter((w) => w.length >= 4);
  return [...new Set(words)].slice(0, max);
}
