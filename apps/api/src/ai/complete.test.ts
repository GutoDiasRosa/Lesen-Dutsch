import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { extractText } from "./complete.ts";
import { AiInvalidOutputError, AiRefusedError, isPermanentStatus } from "./errors.ts";

type Message = Parameters<typeof extractText>[0];
const text = (t: string) =>
  ({ type: "text", text: t, citations: null }) as Anthropic.Beta.BetaTextBlock;
const fallbackBlock = { type: "fallback" } as Anthropic.Beta.BetaFallbackBlock;
const msg = (content: Message["content"], stop_reason: Message["stop_reason"] = "end_turn") => ({
  content,
  stop_reason,
});

describe("extractText", () => {
  it("junta os blocos de texto", () => {
    expect(extractText(msg([text('{"a":'), text("1}")]))).toBe('{"a":1}');
  });

  it("usa só o que veio depois do último fallback", () => {
    const content = [text('{"parcial'), fallbackBlock, text('{"ok":true}')];
    expect(extractText(msg(content))).toBe('{"ok":true}');
  });

  it("transforma recusa em erro sem nova tentativa", () => {
    expect(() => extractText(msg([], "refusal"))).toThrow(AiRefusedError);
  });

  it("trata resposta cortada como saída inválida", () => {
    expect(() => extractText(msg([text("{")], "max_tokens"))).toThrow(AiInvalidOutputError);
  });
});

describe("isPermanentStatus", () => {
  it("trata 400 (sem créditos), 401 e 403 como definitivos", () => {
    expect([400, 401, 403, 404].map(isPermanentStatus)).toEqual([true, true, true, true]);
  });

  it("deixa limite, tempo esgotado, 5xx e rede como passageiros", () => {
    expect([408, 429, 500, 529, undefined].map(isPermanentStatus)).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
  });
});
