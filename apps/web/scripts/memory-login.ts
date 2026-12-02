/**
 * Connexion de la mémoire (Hindsight) au forfait ChatGPT, à faire sur le laptop (phase 5).
 * Hindsight a sa **propre** connexion, séparée de celle de l'app : les jetons de renouvellement
 * tournent, deux services ne doivent jamais partager le même fichier.
 *
 *   pnpm memory:login                       connexion, puis installation dans le conteneur
 *                                           Hindsight de développement (mon-prof-dev-hindsight-1),
 *                                           qui redémarre
 *   pnpm memory:login --container <nom>     autre conteneur
 *   pnpm memory:login --out <fichier>       fichier d'identifiants pour le VPS (docs/deploiement.md)
 *
 * Utilise le CLI officiel de Hindsight (`hindsight-admin`, paquet Python hindsight-api-slim)
 * par `uvx`. Le navigateur s'ouvre ; la page de rappel est sur 127.0.0.1:1455. Les jetons ne
 * sont jamais affichés, et la copie du laptop est effacée à la fin (logout --local-only).
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

/** Même version que l'image Docker (docker/docker-compose.yml). */
const HINDSIGHT_VERSION = "1.3.0";
const DEFAULT_CONTAINER = "mon-prof-dev-hindsight-1";

const { values } = parseArgs({
  options: {
    container: { type: "string" },
    out: { type: "string" },
  },
});

function run(
  command: string,
  args: string[],
  options: { input?: Buffer; quiet?: boolean; env?: Record<string, string> } = {},
): boolean {
  const result = spawnSync(command, args, {
    stdio: [options.input !== undefined ? "pipe" : "inherit", options.quiet ? "ignore" : "inherit", "inherit"],
    input: options.input,
    // Git Bash convertirait les chemins du conteneur (/tmp/…) en chemins Windows.
    env: { ...process.env, MSYS_NO_PATHCONV: "1", ...options.env },
  });
  return result.status === 0;
}

/**
 * Sur le laptop, le CLI ne fait que la connexion : sans ces variables, il avertit que les
 * modèles d'embeddings locaux (installés seulement dans le conteneur) manquent. Sans effet
 * sur le conteneur, qui garde ses modèles locaux.
 */
const CLI_ONLY_ENV = {
  HINDSIGHT_API_EMBEDDINGS_PROVIDER: "openai",
  HINDSIGHT_API_RERANKER_PROVIDER: "none",
};

const admin = (home: string, ...args: string[]) =>
  run("uvx", ["--from", `hindsight-api-slim==${HINDSIGHT_VERSION}`, "hindsight-admin", "chatgpt", "--home", home, ...args], {
    env: CLI_ONLY_ENV,
  });

const home = mkdtempSync(path.join(os.tmpdir(), "mon-prof-hindsight-"));
let ok = false;
try {
  console.log("Connexion de la mémoire (Hindsight) au forfait ChatGPT : le navigateur va s'ouvrir.");
  if (!admin(home, "login")) throw new Error("La connexion n'a pas abouti.");
  const credentials = path.join(home, "credentials.json");

  if (values.out !== undefined) {
    // pnpm --filter lance le script dans apps/web : le chemin part du dossier de la commande.
    copyFileSync(credentials, path.resolve(process.env.INIT_CWD ?? process.cwd(), values.out));
    console.log(`Identifiants écrits dans ${values.out}. Installe-les sur le VPS (docs/deploiement.md), puis efface ce fichier.`);
  } else {
    const container = values.container ?? DEFAULT_CONTAINER;
    console.log(`Installation dans le conteneur ${container}…`);
    // Copie par l'entrée standard : le fichier appartient à l'utilisateur du conteneur.
    const copied = run("docker", ["exec", "-i", container, "sh", "-c", "umask 077 && cat > /tmp/chatgpt.json"], {
      input: readFileSync(credentials),
    });
    if (!copied) throw new Error(`Conteneur ${container} introuvable : lance d'abord \`pnpm memory:up\`.`);
    const installed = run("docker", ["exec", container, "hindsight-admin", "chatgpt", "login", "--from-file", "/tmp/chatgpt.json"]);
    run("docker", ["exec", container, "rm", "-f", "/tmp/chatgpt.json"]);
    if (!installed) throw new Error("Hindsight a refusé le fichier d'identifiants.");
    // Hindsight vérifie sa connexion au démarrage : on le redémarre.
    run("docker", ["restart", container], { quiet: true });
    console.log("Mémoire connectée. Hindsight redémarre (environ 30 secondes).");
  }
  ok = true;
} catch (error) {
  console.error(error instanceof Error ? error.message : "Échec de la connexion.");
} finally {
  // La copie du laptop ne doit plus renouveler les jetons : seul Hindsight le fera.
  admin(home, "logout", "--local-only");
  rmSync(home, { recursive: true, force: true });
}
process.exit(ok ? 0 : 1);
