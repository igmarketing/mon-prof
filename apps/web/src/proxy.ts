import { type NextRequest, NextResponse } from "next/server";

/** Comparaison en temps constant (évite de deviner le mot de passe au chronomètre). */
function safeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

/**
 * Le prototype de la phase 1 utilise le forfait ChatGPT et la clé Azure :
 * il ne doit jamais être ouvert à tous. En développement (127.0.0.1), il est libre.
 * Ailleurs, il exige PROTOTYPE_PASSWORD (authentification HTTP Basic),
 * sinon il est désactivé.
 */
export function proxy(request: NextRequest): NextResponse {
  const password = process.env.PROTOTYPE_PASSWORD;
  if (password === undefined || password === "") {
    if (process.env.NODE_ENV === "production") {
      return new NextResponse(null, { status: 404 });
    }
    return NextResponse.next();
  }
  const header = request.headers.get("authorization");
  if (header?.startsWith("Basic ")) {
    try {
      const decoded = atob(header.slice(6));
      const given = decoded.slice(decoded.indexOf(":") + 1);
      if (safeEqual(given, password)) {
        return NextResponse.next();
      }
    } catch {
      // En-tête mal formé : on redemande.
    }
  }
  return new NextResponse("Accès protégé", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Mon Prof", charset="UTF-8"' },
  });
}

export const config = {
  matcher: ["/proto/:path*", "/api/proto/:path*"],
};
