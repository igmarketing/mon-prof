import { createDatabase, type Database } from "@mon-prof/db";

const store = globalThis as typeof globalThis & { __monProfDb?: Database };

/**
 * Connexion à PostgreSQL (`DATABASE_URL`), partagée par tout le processus.
 * Gardée sur `globalThis` pour survivre aux rechargements à chaud du mode développement.
 */
export function getDb(): Database {
  if (store.__monProfDb === undefined) {
    const url = process.env.DATABASE_URL;
    if (url === undefined || url.trim() === "") {
      throw new Error("DATABASE_URL manquant : voir .env.example et docs/deploiement.md.");
    }
    store.__monProfDb = createDatabase(url).db;
  }
  return store.__monProfDb;
}
