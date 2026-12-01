import { withFileLock } from "../file-lock";
import { PLAN_USAGE_SCOPE } from "./constants";
import { type Credentials, credentialsPath, credentialsSchema, saveCredentials } from "./credentials";

/** Un fichier d'identifiants fait quelques Ko : au-delà, ce n'est pas le bon fichier. */
export const MAX_CREDENTIALS_BYTES = 64 * 1024;

export type UploadResult =
  | { ok: true; credentials: Credentials }
  | { ok: false; message: string };

/**
 * Vérifie un fichier d'identifiants produit sur le laptop par
 * `pnpm chatgpt:login --out <fichier> --host-id <identifiant de cet hôte>` (docs/deploiement.md).
 * Il doit avoir été créé pour cet hôte, contenir un jeton de renouvellement et la permission
 * d'utiliser le forfait.
 */
export function checkUploadedCredentials(text: string, hostId: string): UploadResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, message: "Ce fichier n'est pas un fichier d'identifiants (JSON illisible)." };
  }
  const parsed = credentialsSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, message: "Ce fichier n'est pas un fichier d'identifiants de « pnpm chatgpt:login »." };
  }
  const credentials = parsed.data;
  if (credentials.ext_agent_host_id !== hostId) {
    return {
      ok: false,
      message:
        "Ce fichier a été créé pour un autre hôte. Refais la connexion avec l'identifiant affiché ici (--host-id).",
    };
  }
  if (credentials.refresh_token === null) {
    return { ok: false, message: "Ce fichier n'a pas de jeton de renouvellement : refais la connexion." };
  }
  if (!credentials.scopes.includes(PLAN_USAGE_SCOPE)) {
    return {
      ok: false,
      message: `La permission « ${PLAN_USAGE_SCOPE} » manque : refais la connexion et accepte-la.`,
    };
  }
  return { ok: true, credentials };
}

/**
 * Range les identifiants (écriture atomique, permissions 0600), sous le même verrou que
 * les renouvellements : jamais deux écritures en même temps.
 */
export async function installCredentials(
  credentials: Credentials,
  filePath = credentialsPath(),
): Promise<void> {
  await withFileLock(`${filePath}.lock`, () => saveCredentials(credentials, filePath));
}
