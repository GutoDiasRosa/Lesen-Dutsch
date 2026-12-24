import Anthropic from "@anthropic-ai/sdk";
import {
  AiInvalidOutputError,
  AiRefusedError,
  AiRejectedError,
  AiUnavailableError,
  isPermanentStatus,
} from "./errors.ts";

export interface CompletionRequest {
  system: string;
  prompt: string;
  /** JSON Schema da resposta, no subconjunto aceito pelas saídas estruturadas da API. */
  schema: Record<string, unknown>;
  maxTokens: number;
}

/**
 * Única fronteira com o provedor: recebe o pedido e devolve o texto da resposta, que deve
 * ser JSON. Os testes trocam esta função por uma falsa.
 */
export type Complete = (request: CompletionRequest) => Promise<string>;

export const DEFAULT_MODEL = "claude-opus-5-5";

// Modelos que aceitam `fallbacks: "default"`: se os filtros de segurança recusarem o pedido,
// a própria API refaz a chamada num modelo alternativo.
const SERVER_FALLBACK_MODELS = new Set([
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-fable-5-2",
  "claude-fable-5-1",
  "claude-sonnet-5-5",
]);

export function anthropicComplete({
  apiKey,
  model = DEFAULT_MODEL,
}: {
  apiKey: string;
  model?: string;
}): Complete {
  const client = new Anthropic({ apiKey });
  const fallback = SERVER_FALLBACK_MODELS.has(model)
    ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
    : {};

  return async ({ system, prompt, schema, maxTokens }) => {
    let message: Anthropic.Beta.BetaMessage;
    try {
      // Streaming evita o tempo-limite de HTTP em respostas longas; o SDK monta a mensagem final.
      message = await client.beta.messages
        .stream({
          model,
          max_tokens: maxTokens,
          system,
          messages: [{ role: "user", content: prompt }],
          output_config: { effort: "medium", format: { type: "json_schema", schema } },
          ...fallback,
        })
        .finalMessage();
    } catch (error) {
      if (error instanceof Anthropic.APIError) {
        const message = `Anthropic respondeu ${error.status ?? "sem status"}`;
        throw isPermanentStatus(error.status)
          ? new AiRejectedError(message, { cause: error })
          : new AiUnavailableError(message, { cause: error });
      }
      throw error;
    }
    return extractText(message);
  };
}

/** Lê a resposta final, ou explica por que ela não serve. */
export function extractText(message: Pick<Anthropic.Beta.BetaMessage, "content" | "stop_reason">) {
  if (message.stop_reason === "refusal") throw new AiRefusedError();
  if (message.stop_reason === "max_tokens") {
    throw new AiInvalidOutputError("a resposta passou do limite de tokens e veio cortada");
  }
  // Depois de um fallback no meio da resposta, só vale o que veio depois do último marcador.
  const start = message.content.findLastIndex((block) => block.type === "fallback") + 1;
  return message.content
    .slice(start)
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("");
}
