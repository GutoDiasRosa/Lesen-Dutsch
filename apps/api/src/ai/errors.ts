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

/** Não deu para falar com a API (rede, limite, sobrecarga ou chave inválida). */
export class AiUnavailableError extends Error {
  override name = "AiUnavailableError";
}
