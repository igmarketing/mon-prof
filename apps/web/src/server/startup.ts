import { runMigrations } from "@mon-prof/db";
import { ensureInstallToken } from "./auth/install";
import { purgeExpiredSessions } from "./auth/sessions";
import { getDb } from "./db";
import { startMemorySweeps } from "./memory/connect";
import { migrationsDir } from "./paths";
import { importLegacySettingsFile } from "./settings";
import { rebuildAllMastery } from "./tutor/mastery";

/** Démarrage avec gestion d'erreur : en production, pas de base à jour = pas de service. */
export async function runStartup(): Promise<void> {
  try {
    await startup();
  } catch (error) {
    console.error("[mon-prof] Échec du démarrage (base de données) :", error);
    if (process.env.NODE_ENV === "production") {
      // Coolify relancera le conteneur ; mieux vaut ça qu'une app à moitié fonctionnelle.
      process.exit(1);
    }
  }
}

/**
 * Au démarrage du serveur : migrations, reprise des réglages du prototype, ménage des
 * sessions expirées et, s'il n'y a encore aucun compte, jeton d'installation dans les journaux.
 */
export async function startup(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (url === undefined || url.trim() === "") {
    console.error(
      "[mon-prof] DATABASE_URL manquant : l'app ne peut pas démarrer sans PostgreSQL " +
        "(voir .env.example et docs/deploiement.md).",
    );
    return;
  }
  await runMigrations(url, migrationsDir());
  const db = getDb();
  if (await importLegacySettingsFile(db)) {
    console.log("[mon-prof] Réglages du prototype (data/settings.json) repris dans la base.");
  }
  await purgeExpiredSessions(db);
  // Maîtrise des notions (phase 5) : recalculée à partir des réponses vérifiées.
  await rebuildAllMastery(db);
  // Mémoire narrative (phase 5) : les séances laissées en plan partent à Hindsight.
  startMemorySweeps(db);
  const token = await ensureInstallToken(db);
  if (token !== null) {
    console.log(
      [
        "",
        "==================================================================",
        " Mon Prof : aucun compte. Ouvre /installation et colle ce jeton :",
        `   ${token}`,
        " Il ne sert qu'une fois ; un nouveau est créé à chaque démarrage.",
        "==================================================================",
        "",
      ].join("\n"),
    );
  }
}
