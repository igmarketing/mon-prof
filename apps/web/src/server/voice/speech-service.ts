import { z } from "zod";

/** Adresse du service `speech` (Whisper). */
export function speechServiceUrl(): string {
  return (process.env.SPEECH_URL ?? "http://127.0.0.1:8100").replace(/\/+$/, "");
}

const healthSchema = z.object({
  status: z.string(),
  default_model: z.string(),
  allowed_models: z.array(z.string()),
  loaded_models: z.array(z.string()),
});

export interface SpeechServiceInfo {
  online: boolean;
  defaultModel: string | null;
  allowedModels: string[];
  loadedModels: string[];
}

/** État du service et modèles Whisper que l'admin peut choisir. */
export async function getSpeechServiceInfo(): Promise<SpeechServiceInfo> {
  try {
    const response = await fetch(`${speechServiceUrl()}/health`, {
      signal: AbortSignal.timeout(3_000),
    });
    const data = healthSchema.parse(await response.json());
    return {
      online: data.status === "ok",
      defaultModel: data.default_model,
      allowedModels: data.allowed_models,
      loadedModels: data.loaded_models,
    };
  } catch {
    return { online: false, defaultModel: null, allowedModels: [], loadedModels: [] };
  }
}
