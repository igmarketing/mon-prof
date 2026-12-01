import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Schema = typeof schema;

/**
 * Base de données de l'app. Type commun au pilote de production (postgres.js)
 * et à PGlite (tests) : le code de l'app ne dépend pas du pilote.
 */
export type Database = PgDatabase<PgQueryResultHKT, Schema>;

export interface DatabaseHandle {
  db: Database;
  close: () => Promise<void>;
}

/** Ouvre une connexion à PostgreSQL (`DATABASE_URL`). */
export function createDatabase(url: string, { max = 10 }: { max?: number } = {}): DatabaseHandle {
  const client = postgres(url, {
    max,
    // Les avis du serveur (« extension already exists », etc.) ne vont pas aux journaux.
    onnotice: () => undefined,
  });
  const db = drizzle(client, { schema });
  return { db, close: () => client.end({ timeout: 5 }) };
}
