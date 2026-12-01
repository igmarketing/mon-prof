import { existsSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

// Les secrets (.env) sont à la racine du dépôt : on les charge pour le serveur Next.
const rootEnv = path.resolve(process.cwd(), "..", "..", ".env");
if (existsSync(rootEnv)) {
  process.loadEnvFile(rootEnv);
}

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Le SDK Speech d'Azure ouvre des WebSockets : on le garde hors du bundle serveur.
  serverExternalPackages: ["microsoft-cognitiveservices-speech-sdk"],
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
