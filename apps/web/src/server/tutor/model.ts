import type { ModelEvent, ModelRequest } from "@mon-prof/tutor";
import { streamResponse } from "../chatgpt/responses";

export interface ModelChoice {
  model: string;
  effort: string;
  /** Niveau de service « Fast » du modèle, ou null. */
  serviceTier: string | null;
}

/**
 * Appel au modèle pour le prof, via « Sign in with ChatGPT » (`store: false`, `stream: true`).
 * Le raisonnement revient chiffré pour être renvoyé au deuxième appel d'un tour avec outils.
 */
export function chatgptTutorModel(
  choice: ModelChoice,
  signal?: AbortSignal,
): (request: ModelRequest) => AsyncIterable<ModelEvent> {
  return async function* callModel(request) {
    for await (const event of streamResponse(
      {
        model: choice.model,
        instructions: request.instructions,
        input: request.input,
        tools: request.tools,
        include: ["reasoning.encrypted_content"],
        reasoning: { effort: choice.effort },
        ...(choice.serviceTier !== null ? { service_tier: choice.serviceTier } : {}),
      },
      { signal },
    )) {
      if (event.type === "text_delta" || event.type === "function_call" || event.type === "reasoning") {
        yield event;
      } else if (event.type === "completed") {
        yield { type: "completed" };
      }
    }
  };
}
