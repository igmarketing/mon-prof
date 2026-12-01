import { sessionForApi } from "@/server/auth/current";
import { issueSpeechToken } from "@/server/voice/azure-token";
import { azureConfigFromEnv } from "@/server/voice/azure-tts";

/**
 * Jeton Azure de 10 minutes pour la reconnaissance vocale en direct dans le
 * navigateur. La clé reste sur le serveur. Réservé à un utilisateur connecté.
 */
export async function POST(): Promise<Response> {
  if ((await sessionForApi()) === null) {
    return Response.json(
      { error: "Connexion requise." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  try {
    const token = await issueSpeechToken(azureConfigFromEnv());
    return Response.json(token, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Jeton Azure indisponible." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
