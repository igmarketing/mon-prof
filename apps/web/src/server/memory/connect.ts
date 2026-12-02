import type { Database } from "@mon-prof/db";
import { HindsightClient, hindsightConfigFromEnv } from "./hindsight";
import { ChildMemory } from "./service";

/**
 * Mémoire narrative de l'app : null si `HINDSIGHT_URL` n'est pas défini. Le prof fonctionne
 * alors sans souvenirs (section « Mémoire » vide), comme avant la phase 5.
 */
export function childMemoryFor(db: Database): ChildMemory | null {
  const config = hindsightConfigFromEnv();
  return config === null ? null : new ChildMemory(db, new HindsightClient(config));
}

/** Envoi régulier des séances laissées en plan (enfant parti sans dire au revoir). */
export const SWEEP_EVERY_MS = 10 * 60_000;

let timer: NodeJS.Timeout | null = null;

export function startMemorySweeps(db: Database): void {
  const memory = childMemoryFor(db);
  if (memory === null || timer !== null) return;
  const run = () => {
    // Erreurs ignorées : une séance non envoyée sera reprise au prochain passage.
    void memory.sweep(new Date()).catch(() => undefined);
  };
  setTimeout(run, 30_000).unref();
  timer = setInterval(run, SWEEP_EVERY_MS);
  timer.unref();
}
