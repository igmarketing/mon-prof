import { promises as fs } from "node:fs";
import path from "node:path";
import { isNodeError } from "./files";

interface FileLockOptions {
  /** Délai maximal d'attente du verrou. */
  timeoutMs?: number;
  /** Un verrou plus vieux que ça est considéré comme abandonné. */
  staleMs?: number;
}

/**
 * Exécute `fn` en tenant un verrou exclusif basé sur un fichier.
 * Sert à ne faire qu'un seul renouvellement de jeton à la fois, même entre
 * plusieurs processus (serveur web + script de vérification).
 */
export async function withFileLock<T>(
  lockPath: string,
  fn: () => Promise<T>,
  { timeoutMs = 20_000, staleMs = 60_000 }: FileLockOptions = {},
): Promise<T> {
  await fs.mkdir(path.dirname(lockPath), { recursive: true, mode: 0o700 });
  const deadline = Date.now() + timeoutMs;

  for (;;) {
    try {
      const handle = await fs.open(lockPath, "wx", 0o600);
      try {
        await handle.writeFile(`${process.pid} ${new Date().toISOString()}`);
      } finally {
        await handle.close();
      }
      break;
    } catch (error) {
      if (!isNodeError(error) || error.code !== "EEXIST") {
        throw error;
      }
      const stat = await fs.stat(lockPath).catch(() => null);
      if (stat !== null && Date.now() - stat.mtimeMs > staleMs) {
        await fs.rm(lockPath, { force: true });
        continue;
      }
      if (Date.now() > deadline) {
        throw new Error(`Verrou toujours occupé : ${lockPath}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  try {
    return await fn();
  } finally {
    await fs.rm(lockPath, { force: true });
  }
}
