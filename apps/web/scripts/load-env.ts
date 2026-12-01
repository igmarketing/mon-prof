import { existsSync } from "node:fs";
import path from "node:path";

/** Charge le `.env` de la racine du dépôt pour les scripts (comme le fait Next.js). */
export function loadRootEnv(): void {
  const file = path.resolve(process.cwd(), "..", "..", ".env");
  if (existsSync(file)) {
    process.loadEnvFile(file);
  }
}
