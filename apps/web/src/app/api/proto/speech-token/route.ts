import { issueSpeechToken } from "@/server/voice/azure-token";
import { azureConfigFromEnv } from "@/server/voice/azure-tts";

/**
 * Jeton Azure de 10 minutes pour la reconnaissance vocale en direct dans le
 * navigateur. La clé reste sur le serveur. Protégé comme le reste du prototype (`proxy.ts`).
 */
export async function POST(): Promise<Response> {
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
