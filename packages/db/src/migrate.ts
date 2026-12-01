import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/**
 * Applique les migrations en attente (dossier `packages/db/drizzle`).
 * Appelé au démarrage du service `web` et par `pnpm db:migrate`.
 * Drizzle prend un verrou : deux démarrages simultanés ne les appliquent pas deux fois.
 */
export async function runMigrations(url: string, migrationsFolder: string): Promise<void> {
  const client = postgres(url, { max: 1, onnotice: () => undefined });
  try {
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    await client.end({ timeout: 5 });
  }
}
