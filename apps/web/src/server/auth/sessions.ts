import { authSessions, type Database, USER_ROLES, users } from "@mon-prof/db";
import { and, eq, lte, ne } from "drizzle-orm";
import { isSessionExpired, sessionExpiry, shouldRenewSession } from "./policy";
import { generateToken, hashToken, TOKEN_PATTERN } from "./secrets";

export interface SessionUser {
  id: string;
  username: string;
  role: (typeof USER_ROLES)[number];
  mustChangePassword: boolean;
}

export interface SessionInfo {
  /** Empreinte du jeton (clé primaire en base). */
  id: string;
  expiresAt: Date;
  parentVerifiedAt: Date | null;
  activeChildId: string | null;
}

export interface SessionContext {
  session: SessionInfo;
  user: SessionUser;
}

/**
 * Ouvre une session après une saisie du mot de passe : l'espace parent est donc
 * déverrouillé pour 10 minutes. Le jeton n'est rendu qu'une fois (pour le témoin).
 */
export async function createSession(
  db: Database,
  userId: string,
  now = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateToken();
  const expiresAt = sessionExpiry(now);
  await db.insert(authSessions).values({
    id: hashToken(token),
    userId,
    createdAt: now,
    expiresAt,
    parentVerifiedAt: now,
  });
  return { token, expiresAt };
}

/**
 * Retrouve la session d'un jeton. Session expirée : supprimée. Session active depuis plus
 * d'un jour : prolongée de 30 jours (glissants).
 */
export async function validateSessionToken(
  db: Database,
  token: string,
  now = new Date(),
): Promise<SessionContext | null> {
  if (!TOKEN_PATTERN.test(token)) {
    return null;
  }
  const id = hashToken(token);
  const [row] = await db
    .select({
      id: authSessions.id,
      expiresAt: authSessions.expiresAt,
      parentVerifiedAt: authSessions.parentVerifiedAt,
      activeChildId: authSessions.activeChildId,
      userId: users.id,
      username: users.username,
      role: users.role,
      mustChangePassword: users.mustChangePassword,
    })
    .from(authSessions)
    .innerJoin(users, eq(authSessions.userId, users.id))
    .where(eq(authSessions.id, id))
    .limit(1);
  if (row === undefined) {
    return null;
  }
  if (isSessionExpired(row.expiresAt, now)) {
    await db.delete(authSessions).where(eq(authSessions.id, id));
    return null;
  }
  let expiresAt = row.expiresAt;
  if (shouldRenewSession(expiresAt, now)) {
    expiresAt = sessionExpiry(now);
    await db.update(authSessions).set({ expiresAt }).where(eq(authSessions.id, id));
  }
  return {
    session: {
      id,
      expiresAt,
      parentVerifiedAt: row.parentVerifiedAt,
      activeChildId: row.activeChildId,
    },
    user: {
      id: row.userId,
      username: row.username,
      role: row.role,
      mustChangePassword: row.mustChangePassword,
    },
  };
}

export async function deleteSession(db: Database, sessionId: string): Promise<void> {
  await db.delete(authSessions).where(eq(authSessions.id, sessionId));
}

/** Ferme toutes les sessions d'un compte (sauf, au besoin, celle de l'appareil actuel). */
export async function deleteUserSessions(
  db: Database,
  userId: string,
  { except }: { except?: string } = {},
): Promise<void> {
  await db
    .delete(authSessions)
    .where(
      except === undefined
        ? eq(authSessions.userId, userId)
        : and(eq(authSessions.userId, userId), ne(authSessions.id, except)),
    );
}

/** Déverrouille (date) ou verrouille (`null`) l'espace parent sur cet appareil. */
export async function setParentVerified(
  db: Database,
  sessionId: string,
  at: Date | null,
): Promise<void> {
  await db
    .update(authSessions)
    .set({ parentVerifiedAt: at })
    .where(eq(authSessions.id, sessionId));
}

/**
 * Ouvre le profil d'un enfant sur cet appareil (ou revient au choix du profil avec `null`).
 * Ouvrir un profil verrouille l'espace parent : l'enfant n'y a pas accès.
 */
export async function setActiveChild(
  db: Database,
  sessionId: string,
  childId: string | null,
): Promise<void> {
  await db
    .update(authSessions)
    .set(
      childId === null ? { activeChildId: null } : { activeChildId: childId, parentVerifiedAt: null },
    )
    .where(eq(authSessions.id, sessionId));
}

export async function purgeExpiredSessions(db: Database, now = new Date()): Promise<void> {
  await db.delete(authSessions).where(lte(authSessions.expiresAt, now));
}
