import { ApiError } from "./api.ts";

const minutes = (seconds: number) => Math.max(1, Math.ceil(seconds / 60));

/** Texto curto, em português, para o erro de um pedido de geração. */
export function aiErrorMessage(error: unknown, what: "texto" | "pergunta" = "texto") {
  if (!(error instanceof ApiError)) {
    return "Não consegui falar com o servidor. Confira a conexão e tente de novo.";
  }
  switch (error.code) {
    case "rate_limited": {
      const plural = what === "texto" ? "textos" : "perguntas";
      const wait = error.retryAfter ? ` Tente de novo em ${minutes(error.retryAfter)} min.` : "";
      return `Você chegou ao limite de ${plural} por hora.${wait}`;
    }
    case "question_limit":
      return "Este texto já tem as 3 perguntas. Gere um texto novo para mais perguntas.";
    case "ai_not_configured":
      return "O servidor está sem a chave da IA (ANTHROPIC_API_KEY). Peça para configurá-la.";
    case "ai_unavailable":
      return "A IA não respondeu agora. Espere um pouco e tente de novo.";
    case "ai_rejected":
      return "A Anthropic recusou o pedido: a conta da chave pode estar sem créditos ou a chave é inválida. Confira o Billing no Console da Anthropic.";
    case "ai_invalid_output":
      return `A IA respondeu fora do formato duas vezes. Tente gerar o ${what} de novo.`;
    case "ai_refused":
      return "A IA recusou este pedido. Tente outro tema.";
    case "invalid_request":
      return "O pedido foi recusado. Confira o tema, que pode ter até 200 caracteres.";
    default:
      return `Não consegui gerar o ${what} agora (erro ${error.status}). Tente de novo.`;
  }
}
