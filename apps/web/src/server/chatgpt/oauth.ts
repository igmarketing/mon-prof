import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import {
  AGENT_NAME,
  API_RESOURCE,
  AUTH_ISSUER,
  AUTHORIZE_URL,
  JWKS_URL,
  REQUESTED_SCOPES,
  REVOCATION_URL,
  TOKEN_URL,
} from "./constants";
import { OAuthError, parseErrorBody, readErrorBody } from "./errors";

export function randomUrlSafe(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export interface Pkce {
  verifier: string;
  challenge: string;
}

/** PKCE S256 : défi = SHA-256 du vérificateur, en base64url sans remplissage. */
export function createPkce(): Pkce {
  const verifier = randomUrlSafe(32);
  return { verifier, challenge: pkceChallenge(verifier) };
}

export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export interface AuthorizeParams {
  /** `dynamic_agent_client` pour une première inscription, sinon l'identifiant émis. */
  clientId: string;
  isNewRegistration: boolean;
  hostId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  codeChallenge: string;
  idTokenHint?: string | null;
  loginHint?: string | null;
}

export function buildAuthorizeUrl(params: AuthorizeParams): URL {
  const url = new URL(AUTHORIZE_URL);
  const q = url.searchParams;
  q.set("client_id", params.clientId);
  if (params.isNewRegistration) {
    q.set("agent_name_hint", AGENT_NAME);
  }
  q.set("ext_agent_host_id", params.hostId);
  if (params.idTokenHint) {
    q.set("id_token_hint", params.idTokenHint);
  }
  if (params.loginHint) {
    q.set("login_hint", params.loginHint);
  }
  q.set("response_type", "code");
  q.set("redirect_uri", params.redirectUri);
  q.set("scope", REQUESTED_SCOPES.join(" "));
  q.set("resource", API_RESOURCE);
  q.set("state", params.state);
  q.set("nonce", params.nonce);
  q.set("code_challenge_method", "S256");
  q.set("code_challenge", params.codeChallenge);
  return url;
}

export const tokenResponseSchema = z.looseObject({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  id_token: z.string().min(1).optional(),
  token_type: z.string().optional(),
  expires_in: z.number().optional(),
  scope: z.string().optional(),
  earliest_refresh_at: z.union([z.string(), z.number()]).nullable().optional(),
});

export type TokenResponse = z.infer<typeof tokenResponseSchema>;

async function postTokenForm(body: URLSearchParams): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body,
  });
  if (!response.ok) {
    const { code, message } = parseErrorBody(await readErrorBody(response));
    throw new OAuthError(response.status, code, message);
  }
  const parsed = tokenResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new OAuthError(
      response.status,
      "invalid_token_response",
      "Réponse du serveur de jetons inattendue.",
    );
  }
  return parsed.data;
}

export function exchangeAuthorizationCode(args: {
  clientId: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<TokenResponse> {
  return postTokenForm(
    new URLSearchParams({
      grant_type: "authorization_code",
      client_id: args.clientId,
      code: args.code,
      code_verifier: args.codeVerifier,
      redirect_uri: args.redirectUri,
      resource: API_RESOURCE,
    }),
  );
}

/** Renouvellement : le jeton de renouvellement est à usage unique (rotation). */
export function refreshTokens(args: {
  clientId: string;
  refreshToken: string;
}): Promise<TokenResponse> {
  return postTokenForm(
    new URLSearchParams({
      grant_type: "refresh_token",
      client_id: args.clientId,
      refresh_token: args.refreshToken,
      resource: API_RESOURCE,
    }),
  );
}

export async function revokeRefreshToken(args: {
  clientId: string;
  refreshToken: string;
}): Promise<void> {
  const response = await fetch(REVOCATION_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      token: args.refreshToken,
      token_type_hint: "refresh_token",
      client_id: args.clientId,
    }),
  });
  if (!response.ok) {
    const { code, message } = parseErrorBody(await readErrorBody(response));
    throw new OAuthError(response.status, code, message);
  }
}

const jwks = createRemoteJWKSet(new URL(JWKS_URL));

export interface VerifiedIdentity {
  subject: string;
  email: string | null;
}

/** Vérifie la signature (JWKS d'OpenAI), l'émetteur, l'audience, l'expiration et le nonce. */
export async function verifyIdToken(
  idToken: string,
  args: { clientId: string; nonce?: string },
): Promise<VerifiedIdentity> {
  const { payload } = await jwtVerify(idToken, jwks, {
    issuer: AUTH_ISSUER,
    audience: args.clientId,
    algorithms: ["RS256"],
  });
  if (args.nonce !== undefined && payload.nonce !== args.nonce) {
    throw new OAuthError(0, "invalid_nonce", "Le nonce du jeton d'identité ne correspond pas.");
  }
  if (typeof payload.sub !== "string" || payload.sub === "") {
    throw new OAuthError(0, "invalid_id_token", "Jeton d'identité sans sujet.");
  }
  return {
    subject: payload.sub,
    email: typeof payload.email === "string" ? payload.email : null,
  };
}

export function parseScopes(scope: string | undefined): string[] {
  if (scope === undefined) {
    return [];
  }
  return scope
    .split(/[\s+]+/)
    .map((s) => s.trim())
    .filter((s) => s !== "")
    .sort();
}
