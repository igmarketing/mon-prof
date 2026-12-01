import { withFileLock } from "../file-lock";
import { PLAN_USAGE_SCOPE, UNUSABLE_REFRESH_CODES } from "./constants";
import {
  type Credentials,
  credentialsPath,
  loadCredentials,
  saveCredentials,
  withoutTokens,
} from "./credentials";
import { ChatGptAuthRequiredError, OAuthError } from "./errors";
import { parseScopes, refreshTokens, verifyIdToken } from "./oauth";

/** On renouvelle un peu avant l'expiration pour ne jamais envoyer un jeton périmé. */
const REFRESH_MARGIN_MS = 2 * 60 * 1000;

let inflightRefresh: Promise<Credentials> | null = null;

function isFresh(credentials: Credentials, now = Date.now()): boolean {
  if (credentials.access_token === null || credentials.expires_at === null) {
    return false;
  }
  return Date.parse(credentials.expires_at) - now > REFRESH_MARGIN_MS;
}

function assertPlanScope(credentials: Credentials): void {
  if (!credentials.scopes.includes(PLAN_USAGE_SCOPE)) {
    throw new ChatGptAuthRequiredError(
      "missing_plan_scope",
      `La permission « ${PLAN_USAGE_SCOPE} » n'a pas été accordée. Refaire « pnpm chatgpt:login ».`,
    );
  }
}

async function loadOrThrow(filePath: string): Promise<Credentials> {
  const credentials = await loadCredentials(filePath);
  if (
    credentials === null ||
    (credentials.access_token === null && credentials.refresh_token === null)
  ) {
    throw new ChatGptAuthRequiredError(
      "not_signed_in",
      "Aucune connexion ChatGPT. Lancer « pnpm chatgpt:login » sur le laptop.",
    );
  }
  return credentials;
}

/**
 * Renouvelle les jetons. Un seul renouvellement à la fois : verrou dans le
 * processus (promesse partagée) et entre processus (fichier de verrou).
 */
async function refreshCredentials(
  filePath: string,
  staleAccessToken: string | null,
): Promise<Credentials> {
  return withFileLock(`${filePath}.lock`, async () => {
    // Un autre processus a peut-être déjà renouvelé pendant qu'on attendait le verrou.
    const current = await loadOrThrow(filePath);
    if (current.access_token !== staleAccessToken && isFresh(current)) {
      return current;
    }
    if (current.refresh_token === null) {
      throw new ChatGptAuthRequiredError(
        "refresh_rejected",
        "Plus de jeton de renouvellement. Refaire « pnpm chatgpt:login ».",
      );
    }

    let response;
    try {
      response = await refreshTokens({
        clientId: current.client_id,
        refreshToken: current.refresh_token,
      });
    } catch (error) {
      if (error instanceof OAuthError && UNUSABLE_REFRESH_CODES.has(error.code)) {
        await saveCredentials(withoutTokens(current), filePath);
        throw new ChatGptAuthRequiredError(
          "refresh_rejected",
          `Le renouvellement a été refusé (${error.code}). Refaire « pnpm chatgpt:login ».`,
        );
      }
      // Panne réseau ou serveur : on garde les jetons, on réessaiera.
      throw error;
    }

    if (response.id_token !== undefined) {
      const identity = await verifyIdToken(response.id_token, {
        clientId: current.client_id,
      });
      if (identity.subject !== current.subject) {
        throw new OAuthError(0, "subject_mismatch", "Le compte renouvelé ne correspond pas.");
      }
    }

    const now = new Date();
    const scopes =
      response.scope !== undefined ? parseScopes(response.scope) : current.scopes;
    const next: Credentials = {
      ...current,
      access_token: response.access_token,
      refresh_token: response.refresh_token ?? current.refresh_token,
      id_token: response.id_token ?? current.id_token,
      token_type: response.token_type ?? current.token_type,
      expires_in: response.expires_in ?? null,
      expires_at:
        response.expires_in !== undefined
          ? new Date(now.getTime() + response.expires_in * 1000).toISOString()
          : null,
      earliest_refresh_at: response.earliest_refresh_at ?? null,
      scopes,
      saved_at: now.toISOString(),
    };
    // Jeton d'accès, expiration, permissions et jeton de renouvellement sont remplacés ensemble.
    await saveCredentials(next, filePath);
    return next;
  });
}

export interface AccessTokenOptions {
  /** Forcer un renouvellement (ex. après une réponse 401 de l'API). */
  forceRefresh?: boolean;
  filePath?: string;
}

export async function getValidCredentials({
  forceRefresh = false,
  filePath = credentialsPath(),
}: AccessTokenOptions = {}): Promise<Credentials> {
  const credentials = await loadOrThrow(filePath);
  assertPlanScope(credentials);
  if (!forceRefresh && isFresh(credentials)) {
    return credentials;
  }
  if (inflightRefresh === null) {
    inflightRefresh = refreshCredentials(filePath, credentials.access_token).finally(() => {
      inflightRefresh = null;
    });
  }
  const refreshed = await inflightRefresh;
  assertPlanScope(refreshed);
  return refreshed;
}

export async function getAccessToken(options: AccessTokenOptions = {}): Promise<string> {
  const credentials = await getValidCredentials(options);
  if (credentials.access_token === null) {
    throw new ChatGptAuthRequiredError("not_signed_in", "Jeton d'accès manquant.");
  }
  return credentials.access_token;
}
