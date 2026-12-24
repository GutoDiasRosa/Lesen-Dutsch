/** A resposta não veio no formato combinado. Vale uma nova tentativa. */
export class AiInvalidOutputError extends Error {
  override name = "AiInvalidOutputError";
}

/** Os filtros de segurança recusaram o pedido. Repetir não adianta. */
export class AiRefusedError extends Error {
  override name = "AiRefusedError";
  constructor(message = "a IA recusou o pedido", options?: ErrorOptions) {
    super(message, options);
  }
}

/** Problema passageiro: rede, limite de uso ou sobrecarga. Vale tentar mais tarde. */
export class AiUnavailableError extends Error {
  override name = "AiUnavailableError";
}

/** A Anthropic recusou o pedido (sem créditos, chave inválida, sem permissão). Esperar não resolve. */
export class AiRejectedError extends Error {
  override name = "AiRejectedError";
}

/**
 * Erros 4xx não mudam se repetir, menos 408 (tempo esgotado) e 429 (limite). Sem status é
 * falha de rede. O SDK já repetiu os passageiros antes de o erro chegar aqui.
 */
export function isPermanentStatus(status: number | undefined) {
  return status !== undefined && status >= 400 && status < 500 && status !== 408 && status !== 429;
}
