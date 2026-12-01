import { createDatabase } from "@mon-prof/db";
import { DEFAULT_SETTINGS, loadSettings, type Settings } from "../src/server/settings";

/**
 * Réglages pour les scripts de vérification : ceux de la base si `DATABASE_URL` est défini,
 * sinon les valeurs par défaut (les scripts restent utilisables sans PostgreSQL).
 */
export async function loadScriptSettings(): Promise<Settings> {
  const url = process.env.DATABASE_URL;
  if (url === undefined || url.trim() === "") {
    console.log("(DATABASE_URL absent : réglages par défaut.)");
    return DEFAULT_SETTINGS;
  }
  const { db, close } = createDatabase(url, { max: 1 });
  try {
    return await loadSettings(db);
  } finally {
    await close();
  }
}
