import { randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Écrit un fichier de façon atomique (fichier temporaire puis renommage),
 * avec des permissions réservées au propriétaire (0600 sous Unix).
 * Sous Windows, les permissions Unix ne s'appliquent pas : le fichier reste
 * protégé par les droits du dossier utilisateur.
 */
export async function writeFileAtomic(
  filePath: string,
  contents: string,
  mode = 0o600,
): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tmp = `${filePath}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  await fs.writeFile(tmp, contents, { mode, flag: "wx" });
  try {
    await fs.rename(tmp, filePath);
  } catch (error) {
    await fs.rm(tmp, { force: true });
    throw error;
  }
  await fs.chmod(filePath, mode).catch(() => undefined);
}

/** Lit un fichier JSON. Retourne `null` s'il n'existe pas. */
export async function readJsonFile(filePath: string): Promise<unknown> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as unknown;
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

export function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
