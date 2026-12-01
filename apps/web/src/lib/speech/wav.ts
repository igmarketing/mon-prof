/** Fréquence attendue par Whisper et par la reconnaissance Azure. */
export const SPEECH_SAMPLE_RATE = 16_000;

/**
 * Silence ajouté après la fin de l'enregistrement, avant la reconnaissance.
 * Si l'audio s'arrête en plein son (bouton relâché sur la dernière syllabe),
 * Azure jette le dernier morceau de phrase : « ce qu'est un carré » devient
 * « ce qu'est un ». Une demi-seconde de silence lui permet de le confirmer.
 * Ce n'est pas une limite de pause : l'enfant peut s'arrêter aussi longtemps
 * qu'il veut pendant qu'il parle.
 */
export const END_SILENCE_MS = 500;

/** Nombre d'échantillons pour une durée donnée. */
export function samplesForMs(ms: number, sampleRate = SPEECH_SAMPLE_RATE): number {
  return Math.round((ms * sampleRate) / 1000);
}

/** Échantillons -1 à 1 → PCM 16 bits signé (bornés). */
export function floatToPcm16(samples: Float32Array): Int16Array {
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return pcm;
}

/** Recolle des morceaux d'audio en un seul tableau. */
export function concatSamples(chunks: readonly Float32Array[]): Float32Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/** Encode des échantillons mono (-1 à 1) en WAV PCM 16 bits. */
export function encodeWav(samples: Float32Array, sampleRate = SPEECH_SAMPLE_RATE): ArrayBuffer {
  const bytesPerSample = 2;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // taille du bloc fmt
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);
  new Int16Array(buffer, 44).set(floatToPcm16(samples));
  return buffer;
}
