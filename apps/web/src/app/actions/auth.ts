"use server";

import { redirect } from "next/navigation";
import {
  changePasswordSchema,
  installSchema,
  loginSchema,
  safeReturnPath,
  unlockSchema,
} from "@/lib/forms/auth";
import { fieldErrorsOf, type FormState, formDataToObject } from "@/lib/forms/form-data";
import {
  clearSessionCookie,
  clientIp,
  getCurrentSession,
  PASSWORD_CHANGE_PATH,
  requireSession,
  setSessionCookie,
} from "@/server/auth/current";
import { completeInstallation } from "@/server/auth/install";
import { formatRetryDelay, limiters } from "@/server/auth/rate-limit";
import { createSession, deleteSession, setParentVerified } from "@/server/auth/sessions";
import { authenticate, changePassword, verifyUserPassword } from "@/server/auth/users";
import { getDb } from "@/server/db";

function tooManyAttempts(retryAfterMs: number): FormState {
  return {
    status: "error",
    message: `Trop d'essais. Réessaie dans ${formatRetryDelay(retryAfterMs)}.`,
  };
}

/** Installation : création du compte administrateur avec le jeton des journaux. */
export async function installAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const key = `install:${await clientIp()}`;
  const limit = limiters().install.check(key);
  if (!limit.allowed) {
    return tooManyAttempts(limit.retryAfterMs);
  }
  const raw = formDataToObject(formData);
  const values = { username: raw.username };
  const parsed = installSchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrorsOf(parsed.error), values };
  }
  const db = getDb();
  const result = await completeInstallation(db, parsed.data);
  if (!result.ok) {
    if (result.reason === "already_installed") {
      redirect("/connexion");
    }
    limiters().install.fail(key);
    return {
      status: "error",
      fieldErrors: {
        token: [
          "Jeton invalide. Copie le dernier jeton affiché dans les journaux du service web.",
        ],
      },
      values,
    };
  }
  limiters().install.reset(key);
  const { token } = await createSession(db, result.userId);
  await setSessionCookie(token);
  redirect("/parent/enfants/nouveau");
}

export async function loginAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const raw = formDataToObject(formData);
  const values = { username: raw.username };
  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrorsOf(parsed.error), values };
  }
  const ipKey = `ip:${await clientIp()}`;
  const userKey = `user:${parsed.data.username}`;
  const login = limiters().login;
  for (const key of [ipKey, userKey]) {
    const limit = login.check(key);
    if (!limit.allowed) {
      return { ...tooManyAttempts(limit.retryAfterMs), values };
    }
  }
  const db = getDb();
  const user = await authenticate(db, parsed.data.username, parsed.data.password);
  if (user === null) {
    login.fail(ipKey);
    login.fail(userKey);
    return {
      status: "error",
      message: "Nom d'utilisateur ou mot de passe incorrect.",
      values,
    };
  }
  login.reset(userKey);
  const { token } = await createSession(db, user.id);
  await setSessionCookie(token);
  redirect(user.mustChangePassword ? PASSWORD_CHANGE_PATH : safeReturnPath(raw.suite, "/"));
}

export async function logoutAction(): Promise<void> {
  const context = await getCurrentSession();
  if (context !== null) {
    await deleteSession(getDb(), context.session.id);
  }
  await clearSessionCookie();
  redirect("/connexion");
}

/** Mode parent protégé : redemande le mot de passe pour ouvrir l'espace parent. */
export async function unlockParentAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const raw = formDataToObject(formData);
  const next = safeReturnPath(raw.suite, "/parent");
  const { session, user } = await requireSession(next);
  const key = `unlock:${user.id}`;
  const limit = limiters().unlock.check(key);
  if (!limit.allowed) {
    return tooManyAttempts(limit.retryAfterMs);
  }
  const parsed = unlockSchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrorsOf(parsed.error) };
  }
  const db = getDb();
  if (!(await verifyUserPassword(db, user.id, parsed.data.password))) {
    limiters().unlock.fail(key);
    return { status: "error", fieldErrors: { password: ["Mot de passe incorrect."] } };
  }
  limiters().unlock.reset(key);
  await setParentVerified(db, session.id, new Date());
  redirect(next.startsWith("/parent") ? next : "/parent");
}

/** Quitter l'espace parent : il faudra de nouveau le mot de passe pour y revenir. */
export async function lockParentAction(): Promise<void> {
  const context = await getCurrentSession();
  if (context !== null) {
    await setParentVerified(getDb(), context.session.id, null);
  }
  redirect("/");
}

export async function changePasswordAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const { session, user } = await requireSession(PASSWORD_CHANGE_PATH);
  const key = `unlock:${user.id}`;
  const limit = limiters().unlock.check(key);
  if (!limit.allowed) {
    return tooManyAttempts(limit.retryAfterMs);
  }
  const parsed = changePasswordSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrorsOf(parsed.error) };
  }
  const db = getDb();
  const result = await changePassword(db, {
    userId: user.id,
    currentPassword: parsed.data.currentPassword,
    newPassword: parsed.data.newPassword,
    sessionId: session.id,
  });
  if (result === "wrong_password") {
    limiters().unlock.fail(key);
    return { status: "error", fieldErrors: { currentPassword: ["Mot de passe actuel incorrect."] } };
  }
  limiters().unlock.reset(key);
  await setParentVerified(db, session.id, new Date());
  redirect("/parent?motdepasse=change");
}
