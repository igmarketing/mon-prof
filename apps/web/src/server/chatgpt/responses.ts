import { API_BASE_URL } from "./constants";
import { ChatGptApiError, parseErrorBody, readErrorBody } from "./errors";
import { SseParser } from "@/lib/sse";
import { getAccessToken } from "./token-provider";

/**
 * Niveau d'effort de raisonnement. Les valeurs offertes dépendent du modèle
 * (champ `supported_reasoning_levels` de la liste des modèles, ex. low, medium,
 * high, xhigh, max, ultra) : on ne les code pas en dur.
 */
export type ReasoningEffort = string;
export const REASONING_EFFORT_PATTERN = /^[a-z][a-z0-9_-]{0,31}$/;

export type ContentPart =
  | { type: "input_text"; text: string }
  | { type: "input_image"; image_url: string; detail?: "auto" | "low" | "high" };

/**
 * Élément d'entrée. Pas de rôle `system` : il est refusé par cette voie
 * (on utilise `instructions` ou des messages `developer`). Les appels d'outils et leurs
 * résultats sont renvoyés en entier à chaque appel (`store: false`).
 */
export type InputMessage =
  | { role: "user" | "developer"; content: string | ContentPart[] }
  | { role: "assistant"; content: string }
  | { type: "function_call"; call_id: string; name: string; arguments: string }
  | { type: "function_call_output"; call_id: string; output: string }
  | ({ type: "reasoning" } & Record<string, unknown>);

/** Outil de type fonction (function calling). */
export interface FunctionToolDefinition {
  type: "function";
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  strict: boolean;
}

export interface ResponsesRequest {
  model: string;
  input: InputMessage[];
  instructions?: string;
  reasoning?: { effort: ReasoningEffort };
  tools?: FunctionToolDefinition[];
  /**
   * `reasoning.encrypted_content` : le raisonnement revient chiffré pour être renvoyé
   * au prochain appel du même tour (outils), puisque rien n'est stocké chez OpenAI.
   */
  include?: string[];
  /**
   * Niveau de service offert par le modèle (champ `service_tiers` de la liste des
   * modèles), ex. `priority` = « Fast ». Absent = niveau normal.
   */
  service_tier?: string;
}

export const SERVICE_TIER_PATTERN = /^[a-z][a-z0-9_-]{0,31}$/;

/**
 * Champs refusés par « Sign in with ChatGPT ». Le type `ResponsesRequest`
 * ne les permet pas ; cette liste est une deuxième barrière à l'exécution.
 */
export const FORBIDDEN_FIELDS: readonly string[] = [
  "background",
  "conversation",
  "max_output_tokens",
  "max_tool_calls",
  "metadata",
  "moderation",
  "multi_agent",
  "previous_response_id",
  "prompt",
  "prompt_cache_retention",
  "safety_identifier",
  "temperature",
  "top_logprobs",
  "top_p",
  "truncation",
  "user",
];

/** Construit le corps de la requête : `store: false` et `stream: true` toujours. */
export function buildResponsesBody(request: ResponsesRequest): Record<string, unknown> {
  const body: Record<string, unknown> = { ...request, store: false, stream: true };
  for (const field of FORBIDDEN_FIELDS) {
    if (field in body) {
      throw new Error(`Champ interdit dans une requête au modèle : ${field}`);
    }
  }
  for (const message of request.input) {
    if ("role" in message && (message.role as string) === "system") {
      throw new Error("Le rôle « system » est interdit : utiliser `instructions`.");
    }
  }
  return body;
}

export type ResponseStreamEvent =
  | { type: "text_delta"; delta: string }
  | { type: "function_call"; callId: string; name: string; arguments: string }
  /** Raisonnement chiffré, à renvoyer tel quel (seulement avec `include`). */
  | { type: "reasoning"; item: { type: "reasoning" } & Record<string, unknown> }
  | { type: "completed"; usage: unknown }
  | { type: "other"; eventType: string };

/**
 * Appelle le modèle en streaming et rend les événements utiles.
 * Un flux qui se termine sans `response.completed` est une erreur.
 */
export async function* streamResponse(
  request: ResponsesRequest,
  { signal }: { signal?: AbortSignal } = {},
): AsyncGenerator<ResponseStreamEvent> {
  const body = JSON.stringify(buildResponsesBody(request));

  const send = async (forceRefresh: boolean): Promise<Response> => {
    const token = await getAccessToken({ forceRefresh });
    return fetch(`${API_BASE_URL}/responses`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body,
      signal,
    });
  };

  let response = await send(false);
  if (response.status === 401) {
    // Jeton refusé : un renouvellement forcé, puis un seul nouvel essai.
    await response.body?.cancel();
    response = await send(true);
  }
  if (!response.ok || response.body === null) {
    const { code, message, param } = parseErrorBody(await readErrorBody(response));
    throw new ChatGptApiError(response.status, code, message, param);
  }

  const parser = new SseParser();
  const decoder = new TextDecoder();
  let completed = false;
  const handle = function* (data: string): Generator<ResponseStreamEvent> {
    for (const event of parseResponseEvent(data)) {
      if (event.type === "completed") {
        completed = true;
      }
      yield event;
    }
  };

  const reader = response.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      for (const message of parser.push(decoder.decode(value, { stream: true }))) {
        yield* handle(message.data);
      }
    }
    for (const message of parser.flush()) {
      yield* handle(message.data);
    }
  } finally {
    reader.releaseLock();
  }

  if (!completed) {
    throw new ChatGptApiError(
      null,
      "stream_ended_without_completion",
      "Le flux s'est terminé sans « response.completed ».",
    );
  }
}

/**
 * Un message SSE de l'API Responses → événements utiles. Lève une erreur pour
 * `response.failed`, `response.incomplete` et `error`.
 */
export function* parseResponseEvent(data: string): Generator<ResponseStreamEvent> {
  if (data === "[DONE]") {
    return;
  }
  let event: Record<string, unknown>;
  try {
    event = JSON.parse(data) as Record<string, unknown>;
  } catch {
    return;
  }
  const type = typeof event.type === "string" ? event.type : "unknown";
  switch (type) {
    case "response.output_text.delta": {
      if (typeof event.delta === "string" && event.delta !== "") {
        yield { type: "text_delta", delta: event.delta };
      }
      return;
    }
    case "response.output_item.done": {
      const item = event.item as Record<string, unknown> | undefined;
      if (
        item?.type === "function_call" &&
        typeof item.call_id === "string" &&
        typeof item.name === "string" &&
        typeof item.arguments === "string"
      ) {
        yield { type: "function_call", callId: item.call_id, name: item.name, arguments: item.arguments };
        return;
      }
      if (item?.type === "reasoning" && typeof item.encrypted_content === "string") {
        // Sans identifiant : rien n'est stocké chez OpenAI, on renvoie le contenu lui-même.
        const copy: Record<string, unknown> = { ...item };
        delete copy.id;
        delete copy.status;
        yield { type: "reasoning", item: { ...copy, type: "reasoning" } };
        return;
      }
      yield { type: "other", eventType: type };
      return;
    }
    case "response.completed": {
      const resp = event.response as Record<string, unknown> | undefined;
      yield { type: "completed", usage: resp?.usage ?? null };
      return;
    }
    case "response.failed": {
      const resp = event.response as Record<string, unknown> | undefined;
      const { code, message } = parseErrorBody({ error: resp?.error ?? "unknown_error" });
      throw new ChatGptApiError(null, code, message);
    }
    case "response.incomplete": {
      const resp = event.response as Record<string, unknown> | undefined;
      const details = resp?.incomplete_details as Record<string, unknown> | undefined;
      const reason = typeof details?.reason === "string" ? details.reason : "inconnue";
      throw new ChatGptApiError(null, "response_incomplete", `Réponse incomplète (${reason}).`);
    }
    case "error": {
      const { code, message, param } = parseErrorBody(
        "error" in event ? event : { error: event },
      );
      throw new ChatGptApiError(null, code, message, param);
    }
    default:
      yield { type: "other", eventType: type };
  }
}
