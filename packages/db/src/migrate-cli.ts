/**
 * Applique les migrations : `pnpm db:migrate` (lit DATABASE_URL dans le `.env` de la racine).
 * Le service `web` les applique aussi tout seul au démarrage.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { runMigrations } from "./migrate";

const root = path.resolve(import.meta.dirname, "..", "..", "..");
const envFile = path.join(root, ".env");
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const url = process.env.DATABASE_URL;
if (url === undefined || url === "") {
  console.error("DATABASE_URL manquant (voir .env.example).");
  process.exit(1);
}

await runMigrations(url, path.resolve(import.meta.dirname, "..", "drizzle"));
console.log("Migrations appliquées.");
