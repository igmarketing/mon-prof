import { type Database, users } from "@mon-prof/db";
import { count, eq, sql } from "drizzle-orm";
import { normalizeUsername } from "@/lib/forms/auth";
import { burnVerification, generateTemporaryPassword, hashSecret, verifySecret } from "./secrets";
import { deleteUserSessions } from "./sessions";

export interface AuthenticatedUser {
  id: string;
  username: string;
  mustChangePassword: boolean;
}

export async function countUsers(db: Database): Promise<number> {
  const [row] = await db.select({ value: count() }).from(users);
  return Number(row?.value ?? 0);
}

/** Vérifie un nom d'utilisateur et un mot de passe. `null` si l'un des deux est faux. */
export async function authenticate(
  db: Database,
  username: string,
  password: string,
): Promise<AuthenticatedUser | null> {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.username, normalizeUsername(username)))
    .limit(1);
  if (user === undefined) {
    await burnVerification(password);
    return null;
  }
  if (!(await verifySecret(user.passwordHash, password))) {
    return null;
  }
  return { id: user.id, username: user.username, mustChangePassword: user.mustChangePassword };
}

/** Vérifie le mot de passe d'un compte connu (déverrouillage de l'espace parent). */
export async function verifyUserPassword(
  db: Database,
  userId: string,
  password: string,
): Promise<boolean> {
  const [user] = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (user === undefined) {
    await burnVerification(password);
    return false;
  }
  return verifySecret(user.passwordHash, password);
}

/**
 * Change le mot de passe après vérification de l'actuel. Les autres sessions du compte
 * sont fermées ; celle de cet appareil reste ouverte.
 */
export async function changePassword(
  db: Database,
  input: { userId: string; currentPassword: string; newPassword: string; sessionId: string },
): Promise<"ok" | "wrong_password"> {
  if (!(await verifyUserPassword(db, input.userId, input.currentPassword))) {
    return "wrong_password";
  }
  const passwordHash = await hashSecret(input.newPassword);
  await db
    .update(users)
    .set({ passwordHash, mustChangePassword: false, passwordChangedAt: sql`now()` })
    .where(eq(users.id, input.userId));
  await deleteUserSessions(db, input.userId, { except: input.sessionId });
  return "ok";
}

/**
 * Mot de passe oublié (`pnpm admin:reset-password`) : mot de passe temporaire à changer à la
 * prochaine connexion, et toutes les sessions du compte fermées. `null` si le compte n'existe pas.
 */
export async function resetPassword(
  db: Database,
  username: string,
): Promise<{ username: string; temporaryPassword: string } | null> {
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashSecret(temporaryPassword);
  const [user] = await db
    .update(users)
    .set({ passwordHash, mustChangePassword: true, passwordChangedAt: sql`now()` })
    .where(eq(users.username, normalizeUsername(username)))
    .returning({ id: users.id, username: users.username });
  if (user === undefined) {
    return null;
  }
  await deleteUserSessions(db, user.id);
  return { username: user.username, temporaryPassword };
}
