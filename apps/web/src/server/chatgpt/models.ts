import { z } from "zod";
import { API_BASE_URL } from "./constants";
import { ChatGptApiError, parseErrorBody, readErrorBody } from "./errors";
import { getAccessToken } from "./token-provider";

const modelEntrySchema = z.looseObject({
  slug: z.string().min(1),
  display_name: z.string().optional(),
  visibility: z.string().optional(),
});

const modelsResponseSchema = z.looseObject({
  models: z.array(modelEntrySchema),
});

export interface ModelInfo {
  slug: string;
  displayName: string;
  /** Champs bruts renvoyés par l'API (ex. niveaux de raisonnement), pour l'écran de réglages. */
  raw: Record<string, unknown>;
}

/** Modèles offerts au compte connecté (seulement `visibility == "list"`). */
export async function listModels(): Promise<ModelInfo[]> {
  const send = async (forceRefresh: boolean): Promise<Response> =>
    fetch(`${API_BASE_URL}/models`, {
      headers: { Authorization: `Bearer ${await getAccessToken({ forceRefresh })}` },
    });

  let response = await send(false);
  if (response.status === 401) {
    response = await send(true);
  }
  if (!response.ok) {
    const { code, message, param } = parseErrorBody(await readErrorBody(response));
    throw new ChatGptApiError(response.status, code, message, param);
  }
  const parsed = modelsResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new ChatGptApiError(response.status, "invalid_models_response", "Liste des modèles inattendue.");
  }
  return parsed.data.models
    .filter((m) => m.visibility === "list")
    .map((m) => ({ slug: m.slug, displayName: m.display_name ?? m.slug, raw: m }));
}
