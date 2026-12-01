import type { AzureSpeechConfig } from "./azure-tts";

/** Un jeton Azure Speech est valide 10 minutes. */
const TOKEN_LIFETIME_MS = 10 * 60_000;
/** On réutilise le même jeton pendant 8 minutes, puis on en demande un neuf. */
const TOKEN_REUSE_MS = 8 * 60_000;

export interface SpeechToken {
  token: string;
  region: string;
  /** Validité restante, en ms. */
  expiresInMs: number;
}

let cache: { region: string; token: string; issuedAt: number } | null = null;

/** Pour les tests. */
export function resetSpeechTokenCache(): void {
  cache = null;
}

/**
 * Jeton de courte durée pour la reconnaissance en direct dans le navigateur.
 * La clé Azure ne quitte jamais le serveur ; le jeton n'est jamais journalisé.
 */
export async function issueSpeechToken(
  config: AzureSpeechConfig,
  now = Date.now(),
  fetchImpl: typeof fetch = fetch,
): Promise<SpeechToken> {
  if (!/^[a-z0-9]+$/.test(config.region)) {
    throw new Error("Région Azure invalide.");
  }
  if (cache !== null && cache.region === config.region && now - cache.issuedAt < TOKEN_REUSE_MS) {
    return {
      token: cache.token,
      region: config.region,
      expiresInMs: TOKEN_LIFETIME_MS - (now - cache.issuedAt),
    };
  }
  const response = await fetchImpl(
    `https://${config.region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`,
    {
      method: "POST",
      headers: { "Ocp-Apim-Subscription-Key": config.key },
      body: "",
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!response.ok) {
    throw new Error(`Jeton Azure refusé (erreur ${response.status}).`);
  }
  const token = (await response.text()).trim();
  if (token === "") {
    throw new Error("Jeton Azure vide.");
  }
  cache = { region: config.region, token, issuedAt: now };
  return { token, region: config.region, expiresInMs: TOKEN_LIFETIME_MS };
}
