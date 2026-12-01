import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Consignes fixes du prof (couches 1 à 6 de docs/prof-personnalite.md), dans l'ordre
 * du plus stable au plus changeant. Aucune donnée d'enfant dans ces fichiers.
 */
export const CONSIGNE_FILES = [
  "identite.md",
  "pedagogie.md",
  "encouragement.md",
  "recentrage.md",
  "langue.md",
  "outils.md",
] as const;

/** Dossier `packages/tutor/consignes` quand le code tourne depuis les sources (tests, scripts). */
export function defaultConsignesDir(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "../consignes");
}

/**
 * Lit les fichiers de consignes et les assemble en un seul texte (champ `instructions`
 * de la requête). Le texte est identique d'un appel à l'autre : le modèle peut le garder en cache.
 */
export function loadInstructions(dir: string = defaultConsignesDir()): string {
  return CONSIGNE_FILES.map((name) => readFileSync(join(dir, name), "utf8").trim()).join("\n\n");
}
