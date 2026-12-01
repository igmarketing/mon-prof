import { type Database, installTokens, users } from "@mon-prof/db";
import { count, eq, sql } from "drizzle-orm";
import type { InstallInput } from "@/lib/forms/auth";
import { generateToken, hashSecret, hashToken, TOKEN_PATTERN } from "./secrets";

/**
 * Installation au premier lancement (docs/comptes-securite.md) : tant qu'aucun compte
 * n'existe, le serveur crée un jeton à usage unique et l'écrit dans ses journaux. Sans ce
 * jeton, personne ne peut créer le compte administrateur, même en tombant sur la page avant
 * le parent.
 */

export async function isInstalled(db: Database): Promise<boolean> {
  const [row] = await db.select({ value: count() }).from(users);
  return Number(row?.value ?? 0) > 0;
}

/**
 * Au démarrage : nouveau jeton d'installation si aucun compte n'existe (l'ancien est
 * remplacé), sinon `null` et les jetons restants sont effacés.
 */
export async function ensureInstallToken(db: Database): Promise<string | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`lock table ${users} in share row exclusive mode`);
    const [row] = await tx.select({ value: count() }).from(users);
    await tx.delete(installTokens);
    if (Number(row?.value ?? 0) > 0) {
      return null;
    }
    const token = generateToken();
    await tx.insert(installTokens).values({ tokenHash: hashToken(token) });
    return token;
  });
}

export type InstallResult =
  | { ok: true; userId: string }
  | { ok: false; reason: "already_installed" | "invalid_token" };

/**
 * Crée le compte administrateur. Tout se passe dans une transaction qui verrouille la table
 * des comptes : deux envois simultanés ne peuvent pas créer deux comptes. Le jeton est
 * invalidé ensuite.
 */
export async function completeInstallation(
  db: Database,
  input: InstallInput,
): Promise<InstallResult> {
  const token = input.token.trim();
  // Le hachage Argon2id est lent : on le fait avant d'ouvrir la transaction.
  const passwordHash = await hashSecret(input.password);
  return db.transaction(async (tx): Promise<InstallResult> => {
    await tx.execute(sql`lock table ${users} in share row exclusive mode`);
    const [existing] = await tx.select({ value: count() }).from(users);
    if (Number(existing?.value ?? 0) > 0) {
      return { ok: false, reason: "already_installed" };
    }
    if (!TOKEN_PATTERN.test(token)) {
      return { ok: false, reason: "invalid_token" };
    }
    const [match] = await tx
      .select({ tokenHash: installTokens.tokenHash })
      .from(installTokens)
      .where(eq(installTokens.tokenHash, hashToken(token)))
      .limit(1);
    if (match === undefined) {
      return { ok: false, reason: "invalid_token" };
    }
    const [user] = await tx
      .insert(users)
      .values({ username: input.username, passwordHash, role: "admin" })
      .returning({ id: users.id });
    await tx.delete(installTokens);
    return { ok: true, userId: user.id };
  });
}
