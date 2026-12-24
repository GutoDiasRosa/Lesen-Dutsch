import type { Token } from "@lesen/shared";
import { describe, expect, it } from "vitest";
import { segmentSentence, tokenInfo } from "./segment.ts";

const tk = (t: string, extra: Partial<Token> = {}): Token => ({ t, g: t, ...extra });
const texts = (de: string, tokens: Token[]) =>
  segmentSentence(de, tokens).map((s) => (s.index === undefined ? s.text : `[${s.text}]`));

describe("segmentSentence", () => {
  it("marca cada token e mantém espaços e pontuação como texto", () => {
    expect(texts("Lena wacht auf.", [tk("Lena"), tk("wacht"), tk("auf")])).toEqual([
      "[Lena]",
      " ",
      "[wacht]",
      " ",
      "[auf]",
      ".",
    ]);
  });

  // Bug 4 do protótipo: indexOf achava o token dentro de outra palavra.
  it("não casa o token no meio de outra palavra", () => {
    // "liest" ficou sem token; o "es" não pode ser o pedaço de "liest".
    expect(texts("Lena liest es gern.", [tk("Lena"), tk("es"), tk("gern")])).toEqual([
      "[Lena]",
      " liest ",
      "[es]",
      " ",
      "[gern]",
      ".",
    ]);
  });

  it("não casa no começo de uma palavra maior", () => {
    expect(texts("Dieser Hund, die Katze", [tk("die"), tk("Katze")])).toEqual([
      "Dieser Hund, ",
      "[die]",
      " ",
      "[Katze]",
    ]);
  });

  it("trata letras com trema e ß como parte da palavra", () => {
    expect(texts("Grüße aus Süßen", [tk("aus"), tk("Süß")])).toEqual(["Grüße ", "[aus]", " Süßen"]);
  });

  it("aceita expressões com espaço e ignora token que não está na frase", () => {
    expect(texts("Sie hat es eilig.", [tk("Sie"), tk("xyz"), tk("hat es eilig")])).toEqual([
      "[Sie]",
      " ",
      "[hat es eilig]",
      ".",
    ]);
  });

  it("guarda o índice original do token", () => {
    const tokens = [tk("A"), tk("nicht-da"), tk("B")];
    expect(segmentSentence("A B", tokens).flatMap((s) => s.index ?? [])).toEqual([0, 2]);
  });
});

describe("tokenInfo", () => {
  const wacht = tk("wacht", { l: "aufwachen", g: "acorda", n: "verbo separável" });

  // Exibição do bug 3: a partícula mostrava a própria nota no lugar da tradução do verbo.
  it("dá à partícula a tradução do verbo da mesma frase", () => {
    const auf = tk("auf", { l: "aufwachen", g: "(parte de aufwachen)", p: true });
    expect(tokenInfo(auf, [wacht, auf])).toEqual({
      word: "auf",
      lemma: "aufwachen",
      gloss: "acorda",
      note: "parte do verbo separável aufwachen",
    });
  });

  it("mantém a nota própria da partícula, se houver", () => {
    const auf = tk("auf", { l: "aufwachen", g: "acorda", n: "partícula de aufwachen", p: true });
    expect(tokenInfo(auf, [wacht, auf]).note).toBe("partícula de aufwachen");
  });

  it("usa a tradução da própria partícula quando o verbo não está na frase", () => {
    const auf = tk("auf", { l: "aufwachen", g: "acorda", p: true });
    expect(tokenInfo(auf, [auf]).gloss).toBe("acorda");
  });

  it("esconde a forma de dicionário quando é igual ao trecho", () => {
    expect(tokenInfo(tk("Lena", { l: "lena" }), []).lemma).toBeUndefined();
    expect(tokenInfo(wacht, [wacht])).toEqual({
      word: "wacht",
      lemma: "aufwachen",
      gloss: "acorda",
      note: "verbo separável",
    });
  });
});
