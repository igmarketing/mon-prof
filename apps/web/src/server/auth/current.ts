import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { getDb } from "../db";
import { isInstalled } from "./install";
import { isParentModeActive, SESSION_TTL_MS } from "./policy";
import { type SessionContext, validateSessionToken } from "./sessions";

/**
 * Accès à la session depuis Next.js (pages, actions, routes). Chaque page, action et route
 * vérifie elle-même la session : le proxy ne fait que des vérifications rapides.
 */

export const SESSION_COOKIE = "monprof_session";

export const PASSWORD_CHANGE_PATH = "/parent/mot-de-passe";

function cookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    // En développement, l'app tourne en http://127.0.0.1 ; en production, toujours HTTPS.
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

/** Témoin de session (actions et routes seulement : une page ne peut pas écrire de témoin). */
export async function setSessionCookie(token: string): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(SESSION_TTL_MS / 1000));
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, "", cookieOptions(0));
}

/** Session de la requête en cours (une seule lecture en base par requête). */
export const getCurrentSession = cache(async (): Promise<SessionContext | null> => {
  // Rendu à la requête (jamais prérendu) : la validité dépend de l'heure actuelle.
  await connection();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (token === undefined || token === "") {
    return null;
  }
  return validateSessionToken(getDb(), token);
});

/**
 * Exige une session. Sinon : page d'installation (aucun compte) ou de connexion.
 * Un mot de passe temporaire doit être changé avant d'aller ailleurs.
 */
export async function requireSession(currentPath: string): Promise<SessionContext> {
  const context = await getCurrentSession();
  if (context === null) {
    if (!(await isInstalled(getDb()))) {
      redirect("/installation");
    }
    redirect(`/connexion?suite=${encodeURIComponent(currentPath)}`);
  }
  if (context.user.mustChangePassword && currentPath !== PASSWORD_CHANGE_PATH) {
    redirect(PASSWORD_CHANGE_PATH);
  }
  return context;
}

/** Exige l'espace parent déverrouillé (mot de passe saisi il y a moins de 10 minutes). */
export async function requireParent(currentPath: string): Promise<SessionContext> {
  const context = await requireSession(currentPath);
  if (!isParentModeActive(context.session.parentVerifiedAt, new Date())) {
    redirect(`/parent/deverrouiller?suite=${encodeURIComponent(currentPath)}`);
  }
  return context;
}

/** Pour les routes API : la session, sans redirection. */
export async function sessionForApi(): Promise<SessionContext | null> {
  const context = await getCurrentSession();
  return context === null || context.user.mustChangePassword ? null : context;
}

/**
 * Adresse IP du client pour limiter les tentatives. Derrière le proxy de Coolify,
 * elle arrive dans `X-Forwarded-For`.
 */
export async function clientIp(): Promise<string> {
  const list = await headers();
  const forwarded = list.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || list.get("x-real-ip") || "local";
}
