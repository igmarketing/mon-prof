import path from "node:path";

/**
 * Dossier des données locales : identifiants ChatGPT, réglages, etc.
 * Jamais dans le dépôt (le dossier `data/` est ignoré par git).
 * Sur le VPS, `APP_DATA_DIR` pointe vers un volume privé.
 */
export function dataDir(): string {
  const fromEnv = process.env.APP_DATA_DIR;
  if (fromEnv !== undefined && fromEnv.trim() !== "") {
    return path.resolve(fromEnv);
  }
  // En développement, le processus tourne dans apps/web : on remonte à la racine du dépôt.
  return path.resolve(process.cwd(), "..", "..", "data");
}

/**
 * Migrations de la base (`packages/db/drizzle`). Le processus tourne dans `apps/web`,
 * en développement comme dans le conteneur ; `DB_MIGRATIONS_DIR` permet de le changer.
 */
export function migrationsDir(): string {
  const fromEnv = process.env.DB_MIGRATIONS_DIR;
  if (fromEnv !== undefined && fromEnv.trim() !== "") {
    return path.resolve(fromEnv);
  }
  return path.resolve(process.cwd(), "..", "..", "packages", "db", "drizzle");
}

export function chatgptDir(): string {
  return path.join(dataDir(), "chatgpt");
}
