/**
 * Constantes du programme « Sign in with ChatGPT » (volet applications open source).
 * Source : https://developers.openai.com/siwc/token-sharing-open-source
 * et https://auth.openai.com/.well-known/openid-configuration (vérifié le 2026-12-01).
 */

export const AUTH_ISSUER = "https://auth.openai.com";
export const AUTHORIZE_URL = "https://auth.openai.com/api/accounts/authorize";
export const TOKEN_URL = "https://auth.openai.com/api/accounts/oauth/token";
export const REVOCATION_URL = "https://auth.openai.com/api/accounts/oauth/revoke";
export const JWKS_URL = "https://auth.openai.com/.well-known/jwks.json";

/** Base de l'API et valeur du paramètre `resource` (identiques). */
export const API_BASE_URL = "https://api.openai.com/v1";
export const API_RESOURCE = "https://api.openai.com/v1";

export const PLAN_USAGE_SCOPE = "chatgpt.tokens.use.direct";
export const REQUESTED_SCOPES = [
  "openid",
  "profile",
  "email",
  "offline_access",
  "resource.invoke",
  PLAN_USAGE_SCOPE,
] as const;

/** Point d'entrée de la première inscription : ce n'est PAS l'identifiant client à conserver. */
export const DYNAMIC_CLIENT_ID = "dynamic_agent_client";

/** Nom réel de l'application, envoyé seulement à la première inscription. */
export const AGENT_NAME = "Mon Prof";

/** Rappel en boucle locale : seul le port peut varier (jamais `localhost`). */
export const CALLBACK_HOST = "127.0.0.1";
export const CALLBACK_PATH = "/auth/callback";
export const DEFAULT_CALLBACK_PORT = 1455;

/** Codes qui veulent dire « ce jeton de renouvellement est inutilisable ». */
export const UNUSABLE_REFRESH_CODES: ReadonlySet<string> = new Set([
  "invalid_grant",
  "invalid_refresh_token",
  "token_expired",
  "refresh_token_expired",
  "refresh_token_invalidated",
  "refresh_token_reused",
]);
