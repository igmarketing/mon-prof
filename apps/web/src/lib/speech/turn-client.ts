import { SseParser } from "@/lib/sse";
import type { TurnEvent } from "./types";

/** Test de voix (phase 1) : l'historique voyage avec chaque tour. */
export interface TurnRequest {
  avatar: "femme" | "homme";
  messages: { role: "user" | "assistant"; text: string }[];
  image?: string;
}

/** Tour avec le prof (phase 4) : la séance et son historique sont gardés par le serveur. */
export interface TutorTurnRequest {
  childId: string;
  sessionId: string | null;
  start?: boolean;
  text?: string;
  image?: string;
  answer?: { exerciseId: string; value: string };
  via?: "voix" | "ecrit";
  humeur?: "soleil" | "nuage" | "pluie";
  /** Bouton touché au tableau. */
  choix?: { id: string; option: string };
}

/** Envoie un tour de parole et rend les événements SSE au fur et à mesure. */
export async function runTurn(
  request: TurnRequest,
  onEvent: (event: TurnEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  return postTurn("/api/proto/turn", request, onEvent, signal);
}

export async function runTutorTurn(
  request: TutorTurnRequest,
  onEvent: (event: TurnEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  return postTurn("/api/prof/tour", request, onEvent, signal);
}

async function postTurn(
  url: string,
  request: TurnRequest | TutorTurnRequest,
  onEvent: (event: TurnEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(url, {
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
