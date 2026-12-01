import { defineConfig } from "drizzle-kit";

// `pnpm db:generate` : crée une migration SQL à partir des changements de src/schema.ts.
// Aucune connexion à la base n'est nécessaire pour générer.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./drizzle",
  strict: true,
  verbose: true,
});
