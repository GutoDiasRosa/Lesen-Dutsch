import { describe, expect, it, vi } from "vitest";
import type { Complete, CompletionRequest } from "./complete.ts";
import { AiInvalidOutputError, AiRefusedError } from "./errors.ts";
import { generateQuestion, generateText } from "./generate.ts";

/** IA falsa que devolve as respostas na ordem e guarda os pedidos. */
function fakeAi(...replies: (string | Error)[]) {
  const requests: CompletionRequest[] = [];
  const complete = vi.fn<Complete>(async (req) => {
    requests.push(req);
    const reply = replies.shift();
    if (reply === undefined) throw new Error("a IA falsa ficou sem respostas");
    if (reply instanceof Error) throw reply;
    return reply;
  });
  return { complete, requests };
}

const validQuestion = {
  q: "Wann wacht Lena auf?",
  q_pt: "Quando Lena acorda?",
  options: ["Um sechs Uhr", "Um sieben Uhr", "Um acht Uhr", "Um neun Uhr"],
  answer: 1,
  explain_de: "Im Text steht: um sieben Uhr.",
  explain_pt: "O texto diz: às sete horas.",
};

const questionInput = {
  level: "B2" as const,
  title: "Ein Morgen in Berlin",
  sentences: ["Lena wacht um sieben Uhr auf."],
  previous: [],
};

const validText = {
  title: "Im Café",
  title_pt: "No café",
  sentences: [
    {
      de: "Tom steht früh auf.",
      pt: "Tom levanta cedo.",
      tokens: [
        { t: "Tom", l: "", g: "Tom" },
        { t: "steht", l: "aufstehen", g: "levanta", n: "aufstehen (separável)" },
        { t: "früh", l: "früh", g: "cedo", n: "" },
        { t: "auf", l: "aufstehen", g: "levanta", p: true },
      ],
    },
  ],
};

const textInput = { level: "A2" as const, sentenceCount: 5, learningWords: [] };

describe("generateQuestion", () => {
  it("devolve a pergunta normalizada", async () => {
    const { complete } = fakeAi(JSON.stringify(validQuestion));
    await expect(generateQuestion(complete, questionInput)).resolves.toEqual({
      question: validQuestion.q,
      questionPt: validQuestion.q_pt,
      options: validQuestion.options,
      answer: 1,
      explainDe: validQuestion.explain_de,
      explainPt: validQuestion.explain_pt,
    });
  });

  // Bug 5 do protótipo: Number(null) === 0, então resposta nula virava a alternativa 0.
  it("não transforma resposta nula na alternativa 0", async () => {
    const { complete } = fakeAi(
      JSON.stringify({ ...validQuestion, answer: null }),
      JSON.stringify({ ...validQuestion, answer: null }),
    );
    await expect(generateQuestion(complete, questionInput)).rejects.toBeInstanceOf(
      AiInvalidOutputError,
    );
  });

  it("tenta de novo quando a resposta vem nula e aceita a segunda", async () => {
    const { complete } = fakeAi(
      JSON.stringify({ ...validQuestion, answer: null }),
      JSON.stringify({ ...validQuestion, answer: 2 }),
    );
    const result = await generateQuestion(complete, questionInput);
    expect(result.answer).toBe(2);
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["fora das alternativas", 4],
    ["negativa", -1],
    ["fracionária", 1.5],
    ["em texto", "1"],
  ])("recusa resposta %s", async (_, answer) => {
    const bad = JSON.stringify({ ...validQuestion, answer });
    const { complete } = fakeAi(bad, bad);
    await expect(generateQuestion(complete, questionInput)).rejects.toBeInstanceOf(
      AiInvalidOutputError,
    );
  });

  it("usa no prompt o nível recebido e as perguntas anteriores", async () => {
    const { complete, requests } = fakeAi(JSON.stringify(validQuestion));
    await generateQuestion(complete, { ...questionInput, previous: ["Wer ist Lena?"] });
    expect(requests[0]?.prompt).toContain("nível CEFR B2");
    expect(requests[0]?.prompt).toContain("- Wer ist Lena?");
  });
});

describe("generateText", () => {
  it("tenta de novo quando o JSON vem quebrado", async () => {
    const { complete } = fakeAi('{"title": "Im Caf', JSON.stringify(validText));
    const result = await generateText(complete, textInput);
    expect(result.title).toBe("Im Café");
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it("desiste depois da segunda resposta inválida", async () => {
    const onRetry = vi.fn();
    const { complete } = fakeAi("não é JSON", JSON.stringify({ title: "sem frases" }));
    await expect(generateText(complete, textInput, { onRetry })).rejects.toBeInstanceOf(
      AiInvalidOutputError,
    );
    expect(complete).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("tenta de novo quando a própria chamada avisa que a saída veio cortada", async () => {
    const { complete } = fakeAi(new AiInvalidOutputError("cortada"), JSON.stringify(validText));
    await expect(generateText(complete, textInput)).resolves.toMatchObject({ title: "Im Café" });
  });

  it("não repete o pedido quando a IA recusa", async () => {
    const { complete } = fakeAi(new AiRefusedError());
    await expect(generateText(complete, textInput)).rejects.toBeInstanceOf(AiRefusedError);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("limpa campos vazios e mantém a marca de partícula", async () => {
    const { complete } = fakeAi(JSON.stringify(validText));
    const result = await generateText(complete, textInput);
    expect(result.sentences[0]?.tokens).toEqual([
      { t: "Tom", g: "Tom" },
      { t: "steht", l: "aufstehen", g: "levanta", n: "aufstehen (separável)" },
      { t: "früh", l: "früh", g: "cedo" },
      { t: "auf", l: "aufstehen", g: "levanta", p: true },
    ]);
    expect(result.titlePt).toBe("No café");
  });

  it("descarta frases vazias e falha se não sobrar nenhuma", async () => {
    const empty = JSON.stringify({ ...validText, sentences: [{ de: "  ", pt: "", tokens: [] }] });
    const { complete } = fakeAi(empty, empty);
    await expect(generateText(complete, textInput)).rejects.toBeInstanceOf(AiInvalidOutputError);
  });

  it("monta o prompt com nível, tamanho, tema e palavras em aprendizado", async () => {
    const { complete, requests } = fakeAi(JSON.stringify(validText));
    await generateText(complete, {
      level: "B1",
      sentenceCount: 9,
      topic: "Viagem",
      learningWords: ["der Bahnhof", "umsteigen"],
    });
    const prompt = requests[0]?.prompt ?? "";
    expect(prompt).toContain("nível CEFR B1, com exatamente 9 frases, sobre: Viagem.");
    expect(prompt).toContain("der Bahnhof, umsteigen");
  });

  it("sem tema e sem palavras, deixa o tema livre e não cita vocabulário", async () => {
    const { complete, requests } = fakeAi(JSON.stringify(validText));
    await generateText(complete, textInput);
    const prompt = requests[0]?.prompt ?? "";
    expect(prompt).toContain("um tema do cotidiano à sua escolha");
    expect(prompt).not.toContain("está aprendendo");
  });
});
