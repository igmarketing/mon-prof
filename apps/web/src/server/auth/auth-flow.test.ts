import { authSessions, type DatabaseHandle, installTokens, users } from "@mon-prof/db";
import { createTestDatabase } from "@mon-prof/db/testing";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { completeInstallation, ensureInstallToken, isInstalled } from "./install";
import { SESSION_TTL_MS } from "./policy";
import { hashToken } from "./secrets";
import {
  createSession,
  deleteSession,
  setActiveChild,
  setParentVerified,
  validateSessionToken,
} from "./sessions";
import { authenticate, changePassword, resetPassword, verifyUserPassword } from "./users";

const PASSWORD = "une phrase de passe assez longue";
const DAY = 24 * 60 * 60_000;

let handle: DatabaseHandle;

beforeEach(async () => {
  handle = await createTestDatabase();
});

afterEach(async () => {
  await handle.close();
});

async function install(username = "parent"): Promise<string> {
  const token = await ensureInstallToken(handle.db);
  if (token === null) {
    throw new Error("jeton attendu");
  }
  const result = await completeInstallation(handle.db, {
    token,
    username,
    password: PASSWORD,
    confirmation: PASSWORD,
  });
  if (!result.ok) {
    throw new Error(result.reason);
  }
  return result.userId;
}

describe("installation au premier lancement", () => {
  it("crée un jeton seulement tant qu'aucun compte n'existe, et ne garde que son empreinte", async () => {
    expect(await isInstalled(handle.db)).toBe(false);
    const token = await ensureInstallToken(handle.db);
    expect(token).not.toBeNull();
    const rows = await handle.db.select().from(installTokens);
    expect(rows).toEqual([expect.objectContaining({ tokenHash: hashToken(token ?? "") })]);
  });

  it("remplace l'ancien jeton à chaque démarrage", async () => {
    const first = await ensureInstallToken(handle.db);
    const second = await ensureInstallToken(handle.db);
    const result = await completeInstallation(handle.db, {
      token: first ?? "",
      username: "parent",
      password: PASSWORD,
      confirmation: PASSWORD,
    });
    expect(result).toEqual({ ok: false, reason: "invalid_token" });
    expect(second).not.toBe(first);
  });

  it("refuse un jeton invalide sans créer de compte", async () => {
    await ensureInstallToken(handle.db);
    for (const token of ["", "faux", "a".repeat(43)]) {
      const result = await completeInstallation(handle.db, {
        token,
        username: "parent",
        password: PASSWORD,
        confirmation: PASSWORD,
      });
      expect(result).toEqual({ ok: false, reason: "invalid_token" });
    }
    expect(await isInstalled(handle.db)).toBe(false);
  });

  it("crée le compte administrateur et invalide le jeton", async () => {
    const userId = await install();
    const [user] = await handle.db.select().from(users).where(eq(users.id, userId));
    expect(user.role).toBe("admin");
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(user.passwordHash).not.toContain(PASSWORD);
    expect(await handle.db.select().from(installTokens)).toHaveLength(0);
  });

  it("ne crée jamais un deuxième compte par l'installation", async () => {
    await install();
    expect(await ensureInstallToken(handle.db)).toBeNull();
    const again = await completeInstallation(handle.db, {
      token: "x".repeat(43),
      username: "intrus",
      password: PASSWORD,
      confirmation: PASSWORD,
    });
    expect(again).toEqual({ ok: false, reason: "already_installed" });
    expect(await handle.db.select().from(users)).toHaveLength(1);
  });

  it("résiste à deux envois simultanés avec le bon jeton", async () => {
    const token = (await ensureInstallToken(handle.db)) ?? "";
    const attempt = (username: string) =>
      completeInstallation(handle.db, { token, username, password: PASSWORD, confirmation: PASSWORD });
    const results = await Promise.all([attempt("parent"), attempt("autre")]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await handle.db.select().from(users)).toHaveLength(1);
  });
});

describe("connexion", () => {
  it("accepte le bon mot de passe, sans tenir compte de la casse du nom", async () => {
    await install("parent");
    expect(await authenticate(handle.db, "Parent ", PASSWORD)).toMatchObject({
      username: "parent",
      mustChangePassword: false,
    });
  });

  it("refuse un mauvais mot de passe ou un compte inconnu", async () => {
    await install("parent");
    expect(await authenticate(handle.db, "parent", "mauvais mot de passe")).toBeNull();
    expect(await authenticate(handle.db, "inconnu", PASSWORD)).toBeNull();
  });
});

describe("sessions", () => {
  it("retrouve la session du jeton, jamais avec un autre jeton", async () => {
    const userId = await install();
    const { token } = await createSession(handle.db, userId);
    const context = await validateSessionToken(handle.db, token);
    expect(context?.user).toMatchObject({ id: userId, username: "parent" });
    expect(context?.session.id).toBe(hashToken(token));
    expect(await validateSessionToken(handle.db, `${token.slice(0, -1)}A`)).toBeNull();
    expect(await validateSessionToken(handle.db, "pas-un-jeton")).toBeNull();
  });

  it("ne stocke que l'empreinte du jeton", async () => {
    const userId = await install();
    const { token } = await createSession(handle.db, userId);
    const rows = await handle.db.select().from(authSessions);
    expect(rows.map((r) => r.id)).toEqual([hashToken(token)]);
  });

  it("déverrouille l'espace parent à la connexion", async () => {
    const userId = await install();
    const now = new Date();
    const { token } = await createSession(handle.db, userId, now);
    const context = await validateSessionToken(handle.db, token, now);
    expect(context?.session.parentVerifiedAt?.getTime()).toBe(now.getTime());
  });

  it("supprime une session expirée", async () => {
    const userId = await install();
    const start = new Date("2026-12-01T12:00:00Z");
    const { token } = await createSession(handle.db, userId, start);
    const later = new Date(start.getTime() + SESSION_TTL_MS + 1);
    expect(await validateSessionToken(handle.db, token, later)).toBeNull();
    expect(await handle.db.select().from(authSessions)).toHaveLength(0);
  });

  it("prolonge la session de 30 jours quand elle sert (glissante)", async () => {
    const userId = await install();
    const start = new Date("2026-12-01T12:00:00Z");
    const { token, expiresAt } = await createSession(handle.db, userId, start);
    const twoDaysLater = new Date(start.getTime() + 2 * DAY);
    const context = await validateSessionToken(handle.db, token, twoDaysLater);
    expect(context?.session.expiresAt.getTime()).toBe(twoDaysLater.getTime() + SESSION_TTL_MS);
    expect(context?.session.expiresAt.getTime()).toBeGreaterThan(expiresAt.getTime());
  });

  it("verrouille l'espace parent quand un profil enfant est ouvert", async () => {
    const userId = await install();
    const { token } = await createSession(handle.db, userId);
    const id = hashToken(token);
    await setActiveChild(handle.db, id, null);
    expect((await validateSessionToken(handle.db, token))?.session.parentVerifiedAt).not.toBeNull();
    await setParentVerified(handle.db, id, null);
    expect((await validateSessionToken(handle.db, token))?.session.parentVerifiedAt).toBeNull();
  });

  it("ferme la session à la déconnexion", async () => {
    const userId = await install();
    const { token } = await createSession(handle.db, userId);
    await deleteSession(handle.db, hashToken(token));
    expect(await validateSessionToken(handle.db, token)).toBeNull();
  });
});

describe("changement de mot de passe", () => {
  it("exige le mot de passe actuel", async () => {
    const userId = await install();
    const { token } = await createSession(handle.db, userId);
    const result = await changePassword(handle.db, {
      userId,
      currentPassword: "pas le bon",
      newPassword: "un tout nouveau mot de passe",
      sessionId: hashToken(token),
    });
    expect(result).toBe("wrong_password");
    expect(await verifyUserPassword(handle.db, userId, PASSWORD)).toBe(true);
  });

  it("change le mot de passe et ferme les autres sessions seulement", async () => {
    const userId = await install();
    const here = await createSession(handle.db, userId);
    const elsewhere = await createSession(handle.db, userId);
    const result = await changePassword(handle.db, {
      userId,
      currentPassword: PASSWORD,
      newPassword: "un tout nouveau mot de passe",
      sessionId: hashToken(here.token),
    });
    expect(result).toBe("ok");
    expect(await validateSessionToken(handle.db, here.token)).not.toBeNull();
    expect(await validateSessionToken(handle.db, elsewhere.token)).toBeNull();
    expect(await authenticate(handle.db, "parent", "un tout nouveau mot de passe")).not.toBeNull();
    expect(await authenticate(handle.db, "parent", PASSWORD)).toBeNull();
  });
});

describe("mot de passe oublié (pnpm admin:reset-password)", () => {
  it("ne fait rien pour un compte inconnu", async () => {
    await install();
    expect(await resetPassword(handle.db, "inconnu")).toBeNull();
    expect(await authenticate(handle.db, "parent", PASSWORD)).not.toBeNull();
  });

  it("donne un mot de passe temporaire à changer et ferme toutes les sessions", async () => {
    const userId = await install();
    const { token } = await createSession(handle.db, userId);
    const result = await resetPassword(handle.db, "PARENT");
    expect(result?.username).toBe("parent");
    expect(await validateSessionToken(handle.db, token)).toBeNull();
    expect(await authenticate(handle.db, "parent", PASSWORD)).toBeNull();
    const user = await authenticate(handle.db, "parent", result?.temporaryPassword ?? "");
    expect(user?.mustChangePassword).toBe(true);
  });

  it("lève l'obligation une fois le mot de passe changé", async () => {
    const userId = await install();
    const reset = await resetPassword(handle.db, "parent");
    const { token } = await createSession(handle.db, userId);
    await changePassword(handle.db, {
      userId,
      currentPassword: reset?.temporaryPassword ?? "",
      newPassword: "un tout nouveau mot de passe",
      sessionId: hashToken(token),
    });
    expect((await validateSessionToken(handle.db, token))?.user.mustChangePassword).toBe(false);
  });
});
