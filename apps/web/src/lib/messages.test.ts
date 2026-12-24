import { describe, expect, it } from "vitest";
import { ApiError } from "./api.ts";
import { aiErrorMessage } from "./messages.ts";

describe("aiErrorMessage", () => {
  it("diz quantos minutos esperar no limite por hora", () => {
    const error = new ApiError(429, "rate_limited", 125);
    expect(aiErrorMessage(error)).toBe(
      "Você chegou ao limite de textos por hora. Tente de novo em 3 min.",
    );
  });

  it("explica a falta de chave da IA", () => {
    expect(aiErrorMessage(new ApiError(503, "ai_not_configured"))).toContain("ANTHROPIC_API_KEY");
  });

  it("não manda esperar quando a Anthropic recusa a conta", () => {
    const message = aiErrorMessage(new ApiError(503, "ai_rejected"));
    expect(message).toContain("créditos");
    expect(message).not.toContain("Espere");
  });

  it("separa falha de rede de erro do servidor", () => {
    expect(aiErrorMessage(new TypeError("Failed to fetch"))).toContain("conexão");
    expect(aiErrorMessage(new ApiError(500))).toContain("erro 500");
  });
});
