import { existsSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

// Les secrets (.env) sont à la racine du dépôt : on les charge pour le serveur Next.
const rootEnv = path.resolve(process.cwd(), "..", "..", ".env");
if (existsSync(rootEnv)) {
  process.loadEnvFile(rootEnv);
}

const isDev = process.env.NODE_ENV === "development";

/**
 * Politique de sécurité du contenu, sans nonce (pages servies sans état par requête).
 * blob: et data: : audio des phrases du prof, avatars VRM choisis dans un fichier, textures.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob: data:",
  "font-src 'self'",
  // wss://…stt.speech.microsoft.com : reconnaissance Azure en direct, ouverte par le navigateur.
  `connect-src 'self' blob: data: wss://*.stt.speech.microsoft.com${isDev ? " ws: wss:" : ""}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "same-origin" },
  // Micro permis pour l'app seulement ; caméra (photo de devoir) : par fichier, pas en direct.
  { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=(), payment=()" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]),
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Paquets de l'espace de travail livrés en TypeScript.
  transpilePackages: [
    "@mon-prof/db",
    "@mon-prof/curriculum",
    "@mon-prof/tutor",
    "@mon-prof/exercises",
    "@mon-prof/visuals",
  ],
  // Le SDK Speech d'Azure ouvre des WebSockets : on le garde hors du bundle serveur.
  serverExternalPackages: ["microsoft-cognitiveservices-speech-sdk"],
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
