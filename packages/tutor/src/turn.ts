import type { ModelInputItem } from "./context";
import type { FunctionTool, ToolEvent, ToolResult } from "./tools";
import type { SessionState } from "./state";

/**
 * Un tour du prof : appel au modèle en streaming, puis, s'il appelle des outils,
 * exécution par le code et nouvel appel avec les résultats (au plus `maxRounds` appels).
 * Le modèle et les outils sont injectés : la boucle se teste sans réseau ni base.
 */

export type ModelEvent =
  | { type: "text_delta"; delta: string }
  | { type: "function_call"; callId: string; name: string; arguments: string }
  /** Élément de raisonnement à renvoyer tel quel au prochain appel du même tour. */
  | { type: "reasoning"; item: { type: "reasoning" } & Record<string, unknown> }
  | { type: "completed" };

export interface ModelRequest {
  instructions: string;
  input: ModelInputItem[];
  tools: FunctionTool[];
}

export interface TurnDeps {
  callModel(request: ModelRequest): AsyncIterable<ModelEvent>;
  executeTool(name: string, rawArguments: string, state: SessionState): Promise<ToolResult>;
}

export type TurnOutput =
  | { type: "text_delta"; delta: string }
  | { type: "tool"; name: string; ok: boolean; event: ToolEvent }
  | { type: "done"; text: string; rounds: number; toolCalls: number; state: SessionState };

export const DEFAULT_MAX_ROUNDS = 4;

export async function* runTutorTurn(
  request: ModelRequest,
  initialState: SessionState,
  deps: TurnDeps,
  { maxRounds = DEFAULT_MAX_ROUNDS }: { maxRounds?: number } = {},
): AsyncGenerator<TurnOutput> {
  let input = [...request.input];
  let state = initialState;
  let text = "";
  let rounds = 0;
  let toolCalls = 0;

  while (rounds < maxRounds) {
    rounds += 1;
    const calls: { callId: string; name: string; arguments: string }[] = [];
    const reasoning: ModelInputItem[] = [];
    let roundText = "";

    for await (const event of deps.callModel({ ...request, input })) {
      if (event.type === "text_delta") {
        let delta = event.delta;
        // Texte d'un nouvel appel après un outil : on garde un espace entre les deux.
        if (roundText === "" && text !== "" && !/\s$/.test(text) && !/^\s/.test(delta)) {
          delta = ` ${delta}`;
        }
        roundText += delta;
        yield { type: "text_delta", delta };
      } else if (event.type === "function_call") {
        calls.push({ callId: event.callId, name: event.name, arguments: event.arguments });
      } else if (event.type === "reasoning") {
        reasoning.push(event.item);
      }
    }
    text += roundText;
    if (calls.length === 0) break;

    let followUp = roundText.trim() === "";
    const outputs: ModelInputItem[] = [];
    for (const call of calls) {
      toolCalls += 1;
      const result = await deps.executeTool(call.name, call.arguments, state);
      state = result.state;
      if (result.needsFollowUp) followUp = true;
      outputs.push({ type: "function_call_output", call_id: call.callId, output: JSON.stringify(result.output) });
      yield { type: "tool", name: call.name, ok: result.ok, event: result.event };
    }
    if (!followUp) break;
    if (roundText.trim() !== "") {
      // Le modèle sera rappelé : ce qu'il a déjà dit forme une phrase complète, à dire tout de suite.
      text += "\n";
      yield { type: "text_delta", delta: "\n" };
    }
    input = [
      ...input,
      ...reasoning,
      ...(roundText.trim() !== "" ? [{ role: "assistant" as const, content: roundText }] : []),
      ...calls.map((c) => ({
        type: "function_call" as const,
        call_id: c.callId,
        name: c.name,
        arguments: c.arguments,
      })),
      ...outputs,
    ];
  }

  yield { type: "done", text: text.replace(/\s+/g, " ").trim(), rounds, toolCalls, state };
}
