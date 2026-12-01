import { randomUUID } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import { readJsonFile, writeFileAtomic } from "../files";
import { chatgptDir } from "../paths";

/**
 * Fichier d'identifiants d'une inscription « Sign in with ChatGPT ».
 * Contient des jetons : jamais dans le dépôt, la base de données ou les journaux.
 */
export const credentialsSchema = z.object({
  version: z.literal(1),
  email: z.string().nullable(),
  issuer: z.string(),
  subject: z.string(),
  client_id: z.string().min(1),
  /** Hôte qui a fait la connexion (informatif). */
  ext_agent_host_id: z.string(),
  id_token: z.string().nullable(),
  access_token: z.string().nullable(),
  refresh_token: z.string().nullable(),
  token_type: z.string(),
  expires_in: z.number().nullable(),
  /** Date d'expiration du jeton d'accès (ISO). */
  expires_at: z.string().nullable(),
  earliest_refresh_at: z.union([z.string(), z.number()]).nullable(),
  scopes: z.array(z.string()),
  saved_at: z.string(),
});

export type Credentials = z.infer<typeof credentialsSchema>;

export function credentialsPath(): string {
  const fromEnv = process.env.CHATGPT_CREDENTIALS_FILE;
  if (fromEnv !== undefined && fromEnv.trim() !== "") {
    return path.resolve(fromEnv);
  }
  return path.join(chatgptDir(), "credentials.json");
}

export async function loadCredentials(
  filePath = credentialsPath(),
): Promise<Credentials | null> {
  const raw = await readJsonFile(filePath);
  if (raw === null) {
    return null;
  }
  const parsed = credentialsSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Fichier d'identifiants ChatGPT invalide (${filePath}). Refaire « pnpm chatgpt:login ».`,
    );
  }
  return parsed.data;
}

export async function saveCredentials(
  credentials: Credentials,
  filePath = credentialsPath(),
): Promise<void> {
  const valid = credentialsSchema.parse(credentials);
  await writeFileAtomic(filePath, `${JSON.stringify(valid, null, 2)}\n`);
}

/**
 * Efface les jetons inutilisables, mais garde l'identifiant client, le compte
 * et le jeton d'identité (indice pour la prochaine connexion).
 */
export function withoutTokens(credentials: Credentials): Credentials {
  return {
    ...credentials,
    access_token: null,
    refresh_token: null,
    expires_in: null,
    expires_at: null,
    earliest_refresh_at: null,
    saved_at: new Date().toISOString(),
  };
}

const hostFileSchema = z.object({
  ext_agent_host_id: z.string().regex(/^urn:uuid:[0-9a-f-]{36}$/),
  created_at: z.string(),
});

function hostFilePath(): string {
  return path.join(chatgptDir(), "host.json");
}

/**
 * Identifiant opaque et stable de cet hôte (laptop ou VPS), créé une seule fois.
 * Il ne faut jamais le copier d'une machine à l'autre.
 */
export async function getOrCreateHostId(): Promise<string> {
  const filePath = hostFilePath();
  const raw = await readJsonFile(filePath);
  if (raw !== null) {
    return hostFileSchema.parse(raw).ext_agent_host_id;
  }
  const hostId = `urn:uuid:${randomUUID()}`;
  await writeFileAtomic(
    filePath,
    `${JSON.stringify({ ext_agent_host_id: hostId, created_at: new Date().toISOString() }, null, 2)}\n`,
  );
  return hostId;
}
