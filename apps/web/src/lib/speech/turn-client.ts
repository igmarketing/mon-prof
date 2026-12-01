import { SseParser } from "@/lib/sse";
import type { TurnEvent } from "./types";

export interface TurnRequest {
  avatar: "femme" | "homme";
  messages: { role: "user" | "assistant"; text: string }[];
  image?: string;
}

/** Envoie un tour de parole et rend les événements SSE au fur et à mesure. */
export async function runTurn(
  request: TurnRequest,
  onEvent: (event: TurnEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch("/api/proto/turn", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  if (!response.ok || response.body === null) {
    onEvent({
      type: "error",
      code: `http_${response.status}`,
      message: `Le serveur a répondu ${response.status}.`,
    });
    return;
  }
  const parser = new SseParser();
  const decoder = new TextDecoder();
  const reader = response.body.getReader();
  const dispatch = (data: string) => {
    try {
      onEvent(JSON.parse(data) as TurnEvent);
    } catch {
      // Message illisible : ignoré.
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    for (const message of parser.push(decoder.decode(value, { stream: true }))) {
      dispatch(message.data);
    }
  }
  for (const message of parser.flush()) {
    dispatch(message.data);
  }
}
