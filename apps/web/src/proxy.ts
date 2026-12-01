import { type NextRequest, NextResponse } from "next/server";

/**
 * Vérifications rapides avant chaque requête (aucun accès à la base ici : chaque page,
 * action et route vérifie elle-même la session).
 *
 * 1. Routes API qui modifient des données : l'en-tête `Origin` doit être celui de l'app
 *    (protection CSRF ; les actions serveur de Next le vérifient déjà d'elles-mêmes).
 * 2. Session de 30 jours glissants : à chaque page, le témoin est prolongé dans le navigateur.
 *    La base garde sa propre date d'expiration, qui fait foi.
 */

const SESSION_COOKIE = "monprof_session";
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) {
    // Pas d'en-tête Origin : requête hors navigateur ou même origine sur un vieux navigateur.
    // Le témoin SameSite=Lax n'est de toute façon pas envoyé par un autre site.
    return true;
  }
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/api/") && !SAFE_METHODS.has(request.method) && !sameOrigin(request)) {
    return NextResponse.json({ error: "Origine refusée." }, { status: 403 });
  }

  const response = NextResponse.next();
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token && request.method === "GET" && !pathname.startsWith("/api/")) {
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
  }
  return response;
}

export const config = {
  // Tout sauf les fichiers statiques (scripts, images, avatars VRM).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|avatars/).*)"],
};
