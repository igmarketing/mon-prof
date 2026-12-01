/**
 * Vérifie la synthèse Azure phrase par phrase : audio, visèmes, frontières de mots, délai.
 *
 *   pnpm tts:check
 *   pnpm tts:check --voice fr-CA-ThierryNeural --rate -10 --text "Bonjour !"
 *
 * Les fichiers MP3 sont écrits dans data/audio-test/ (jamais dans le dépôt).
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { dataDir } from "../src/server/paths";
import { AzureTtsSession, azureConfigFromEnv } from "../src/server/voice/azure-tts";
import { loadRootEnv } from "./load-env";
import { loadScriptSettings } from "./script-settings";

const SAMPLE = [
  "Salut ! Aujourd'hui, on regarde les fractions ensemble.",
  "Imagine une pizza coupée en quatre morceaux égaux.",
  "Si tu en manges un, combien en reste-t-il ?",
];

async function main(): Promise<void> {
  loadRootEnv();
  const { values } = parseArgs({
    options: {
      voice: { type: "string", multiple: true },
      rate: { type: "string" },
      text: { type: "string" },
    },
  });
  const settings = await loadScriptSettings();
  const voices = values.voice ?? [settings.voice.femme, settings.voice.homme];
  const rate = values.rate !== undefined ? Number(values.rate) : settings.voice.ratePercent;
  const sentences = values.text !== undefined ? [values.text] : SAMPLE;
  const outDir = path.join(dataDir(), "audio-test");
  await fs.mkdir(outDir, { recursive: true });

  const session = new AzureTtsSession(azureConfigFromEnv());
  try {
    for (const voice of voices) {
      console.log(`\n${voice} (débit ${rate} %)`);
      for (const [i, text] of sentences.entries()) {
        const start = performance.now();
        const result = await session.synthesize(text, voice, rate);
        const ms = performance.now() - start;
        const file = path.join(outDir, `${voice.replace(/[^\w-]/g, "_")}-${i + 1}.mp3`);
        await fs.writeFile(file, result.audio);
        const unaligned = result.words.filter((w) => w.start === -1).length;
        console.log(
          `  ${ms.toFixed(0).padStart(5)} ms  audio ${(result.durationMs / 1000).toFixed(1)} s  ` +
            `visèmes ${result.visemes.length}  mots ${result.words.length}` +
            (unaligned > 0 ? ` (${unaligned} non alignés)` : "") +
            `  « ${text} »`,
        );
      }
    }
    console.log(`\nFichiers audio : ${outDir}`);
  } finally {
    session.close();
  }
}

main().catch((error: unknown) => {
  console.error(`\nÉchec : ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
