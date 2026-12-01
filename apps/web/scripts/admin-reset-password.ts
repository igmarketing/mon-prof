/**
 * Mot de passe oublié (pas de service de courriel) :
 *
 *   pnpm admin:reset-password <nom_utilisateur>
 *
 * Dans le terminal Coolify du service `web`. Crée un mot de passe temporaire, affiché une
 * seule fois ici, à changer à la prochaine connexion. Toutes les sessions du compte sont fermées.
 */
import { createDatabase } from "@mon-prof/db";
import { usernameSchema } from "../src/lib/forms/auth";
import { resetPassword } from "../src/server/auth/users";
import { loadRootEnv } from "./load-env";

async function main(): Promise<number> {
  loadRootEnv();
  const arg = process.argv.slice(2).find((value) => value !== "--");
  const username = usernameSchema.safeParse(arg ?? "");
  if (!username.success) {
    console.error("Utilisation : pnpm admin:reset-password <nom_utilisateur>");
    return 1;
  }
  const url = process.env.DATABASE_URL;
  if (url === undefined || url.trim() === "") {
    console.error("DATABASE_URL manquant (voir .env.example).");
    return 1;
  }

  const { db, close } = createDatabase(url, { max: 1 });
  try {
    const result = await resetPassword(db, username.data);
    if (result === null) {
      console.error(`Aucun compte « ${username.data} ».`);
      return 1;
    }
    console.log(
      [
        "",
        `Mot de passe temporaire de « ${result.username} » (affiché une seule fois) :`,
        "",
        `   ${result.temporaryPassword}`,
        "",
        "Il devra être changé à la prochaine connexion. Les sessions ouvertes ont été fermées.",
        "",
      ].join("\n"),
    );
    return 0;
  } finally {
    await close();
  }
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  },
);
