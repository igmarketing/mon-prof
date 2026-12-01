import * as sdk from "microsoft-cognitiveservices-speech-sdk";
import { END_SILENCE_MS } from "@/lib/speech/wav";
import type { AzureSpeechConfig } from "./azure-tts";

export interface AzureRecognition {
  text: string;
  processingMs: number;
}

/**
 * Ajoute `ms` de silence à la fin d'un WAV PCM (en-tête mis à jour).
 * Rend le WAV tel quel s'il n'a pas la forme attendue (bloc `data` en dernier).
 */
export function appendSilence(wav: Buffer, ms: number): Buffer {
  if (wav.length < 12 || wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") {
    return wav;
  }
  let offset = 12;
  let blockAlign = 0;
  let sampleRate = 0;
  while (offset + 8 <= wav.length) {
    const id = wav.toString("ascii", offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    if (id === "fmt " && offset + 24 <= wav.length) {
      sampleRate = wav.readUInt32LE(offset + 12);
      blockAlign = wav.readUInt16LE(offset + 20);
    }
    if (id === "data") {
      const dataStart = offset + 8;
      if (blockAlign === 0 || sampleRate === 0 || dataStart + size !== wav.length) {
        return wav;
      }
      const padBytes = Math.round((sampleRate * ms) / 1000) * blockAlign;
      const out = Buffer.concat([wav, Buffer.alloc(padBytes)]);
      out.writeUInt32LE(out.length - 8, 4);
      out.writeUInt32LE(size + padBytes, offset + 4);
      return out;
    }
    offset += 8 + size + (size % 2);
  }
  return wav;
}

/**
 * Reconnaissance vocale Azure en français du Québec (fr-CA), à partir d'un WAV
 * PCM 16 kHz mono. `phrases` : mots attendus, pour aider la reconnaissance.
 * Un court silence est ajouté à la fin pour qu'Azure garde le dernier mot
 * (voir `END_SILENCE_MS`). L'audio n'est ni conservé ni journalisé par Mon Prof.
 */
export function recognizeWithAzure(
  config: AzureSpeechConfig,
  wav: Buffer,
  phrases: readonly string[] = [],
): Promise<AzureRecognition> {
  const speechConfig = sdk.SpeechConfig.fromSubscription(config.key, config.region);
  speechConfig.speechRecognitionLanguage = "fr-CA";
  const audioConfig = sdk.AudioConfig.fromWavFileInput(appendSilence(wav, END_SILENCE_MS));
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
