import {
  questionSchema,
  textDetailSchema,
  textListSchema,
  type CreateTextRequest,
} from "@lesen/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { CompletionRequest } from "../ai/complete.ts";
import { AiRejectedError, AiUnavailableError } from "../ai/errors.ts";
import { buildApp } from "../app.ts";
import { fixedTokenAuth, OWNER_ID } from "../auth.ts";
import { ensureSampleText } from "../db/repo.ts";
import { questions, texts } from "../db/schema.ts";
import { createTestDb } from "../test/db.ts";

const OTHER_ID = "00000000-0000-4000-8000-000000000002";
const token = "token-de-teste-bem-comprido";
const otherToken = "outro-token-de-teste-comprido";
const auth = { authorization: `Bearer ${token}` };

const aiText = {
  title: "Am Bahnhof",
  title_pt: "Na estação",
  sentences: [
    {
      de: "Der Zug kommt.",
      pt: "O trem chega.",
      tokens: [
        { t: "Der Zug", l: "der Zug", g: "o trem" },
        { t: "kommt", l: "kommen", g: "chega" },
      ],
    },
    {
      de: "Anna steigt ein.",
      pt: "Anna embarca.",
      tokens: [
        { t: "Anna", l: "Anna", g: "Anna" },
        { t: "steigt", l: "einsteigen", g: "embarca" },
        { t: "ein", l: "einsteigen", g: "embarca", p: true },
      ],
    },
  ],
};
const aiQuestion = {
  q: "Wer steigt ein?",
  q_pt: "Quem embarca?",
  options: ["Anna", "Tom", "Lena", "Max"],
  answer: 0,
  explain_de: "Anna steigt ein.",
  explain_pt: "Anna embarca.",
};

const { db, close } = await createTestDb(OWNER_ID, OTHER_ID);
const requests: CompletionRequest[] = [];
let replies: (string | Error)[] = [];

const ownerAuth = fixedTokenAuth(token, OWNER_ID);
const otherAuth = fixedTokenAuth(otherToken, OTHER_ID);
const app = await buildApp({
  authenticate: async (req) => (await ownerAuth(req)) ?? otherAuth(req),
  webOrigins: [],
  db,
  ai: async (req) => {
    requests.push(req);
    const reply = replies.shift();
    if (reply === undefined) throw new Error("a IA falsa ficou sem respostas");
    if (reply instanceof Error) throw reply;
    return reply;
  },
  limits: { textsPerHour: 3, questionsPerHour: 5 },
});
afterAll(async () => {
  await app.close();
  await close();
});

beforeEach(async () => {
  await db.delete(texts);
  await ensureSampleText(db, OWNER_ID);
  requests.length = 0;
  replies = [];
});

const postText = (body: CreateTextRequest, headers = auth) =>
  app.inject({ method: "POST", url: "/ai/text", headers, payload: body });
const postQuestion = (textId: string) =>
  app.inject({ method: "POST", url: "/ai/question", headers: auth, payload: { textId } });

async function createText(body: CreateTextRequest = { level: "B2", length: "short" }) {
  replies.push(JSON.stringify(aiText));
  const res = await postText(body);
  expect(res.statusCode).toBe(201);
  return textDetailSchema.parse(res.json());
}

describe("histórico de textos", () => {
  it("começa só com o texto de exemplo, que não conta como gerado", async () => {
    const list = textListSchema.parse((await app.inject({ url: "/texts", headers: auth })).json());
    expect(list.generatedCount).toBe(0);
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ isSample: true, title: "Ein Morgen in Berlin" });
  });

  it("não duplica o texto de exemplo", async () => {
    await ensureSampleText(db, OWNER_ID);
    const list = textListSchema.parse((await app.inject({ url: "/texts", headers: auth })).json());
    expect(list.items.filter((t) => t.isSample)).toHaveLength(1);
  });

  it("grava o texto gerado e o lista primeiro", async () => {
    const created = await createText({ level: "B2", length: "medium", topic: "  Viagem  " });
    expect(created).toMatchObject({ level: "B2", topic: "Viagem", isSample: false, questions: [] });
    expect(created.sentences[1]?.tokens[2]).toEqual({
      t: "ein",
      l: "einsteigen",
      g: "embarca",
      p: true,
    });
    expect(requests[0]?.prompt).toContain("com exatamente 9 frases, sobre: Viagem.");

    const list = textListSchema.parse((await app.inject({ url: "/texts", headers: auth })).json());
    expect(list.generatedCount).toBe(1);
    expect(list.items[0]).toMatchObject({ id: created.id, sentenceCount: 2, questionCount: 0 });

    const detail = await app.inject({ url: `/texts/${created.id}`, headers: auth });
    expect(textDetailSchema.parse(detail.json())).toEqual(created);
  });

  it("não mostra o texto de outra pessoa", async () => {
    const created = await createText();
    const res = await app.inject({
      url: `/texts/${created.id}`,
      headers: { authorization: `Bearer ${otherToken}` },
    });
    expect(res.statusCode).toBe(404);
  });

  it("responde 404 para id malformado", async () => {
    expect((await app.inject({ url: "/texts/abc", headers: auth })).statusCode).toBe(404);
  });
});

describe("POST /ai/text", () => {
  it.each([
    ["nível desconhecido", { level: "C2", length: "short" }],
    ["tamanho desconhecido", { level: "A1", length: "huge" }],
    ["tema longo demais", { level: "A1", length: "short", topic: "x".repeat(201) }],
  ])("recusa %s", async (_, body) => {
    const res = await postText(body as CreateTextRequest);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: "invalid_request" });
  });

  it("não grava nada quando a IA erra duas vezes", async () => {
    replies.push("{quebrado", JSON.stringify({ title: "sem frases" }));
    const res = await postText({ level: "A1", length: "short" });
    expect(res.statusCode).toBe(502);
    expect(res.json()).toEqual({ error: "ai_invalid_output" });
    expect(await db.$count(texts)).toBe(1); // só o de exemplo
  });

  it("limita os textos por hora e diz quando tentar de novo", async () => {
    for (let i = 0; i < 3; i++) await createText();
    const res = await postText({ level: "A1", length: "short" });
    expect(res.statusCode).toBe(429);
    expect(res.json()).toEqual({ error: "rate_limited" });
    const retryAfter = Number(res.headers["retry-after"]);
    expect(retryAfter).toBeGreaterThan(3500);
    expect(retryAfter).toBeLessThanOrEqual(3600);
    expect(requests).toHaveLength(3);
  });

  it("põe no prompt as palavras em aprendizado", async () => {
    const { vocabulary } = await import("../db/schema.ts");
    await db.insert(vocabulary).values([
      { userId: OWNER_ID, lemmaKey: "der zug", lemma: "der Zug", status: "learning" },
      { userId: OWNER_ID, lemmaKey: "kommen", lemma: "kommen", status: "known" },
    ]);
    try {
      await createText();
      expect(requests[0]?.prompt).toContain("O aluno está aprendendo estas palavras: der Zug.");
    } finally {
      await db.delete(vocabulary);
    }
  });
});

describe("POST /ai/question", () => {
  // Bug 2 do protótipo: a pergunta usava o nível selecionado na tela, e não o do texto.
  it("usa o nível do texto, mesmo que o pedido traga outro", async () => {
    const created = await createText({ level: "B2", length: "short" });
    replies.push(JSON.stringify(aiQuestion));
    const res = await app.inject({
      method: "POST",
      url: "/ai/question",
      headers: auth,
      payload: { textId: created.id, level: "A1" },
    });
    expect(res.statusCode).toBe(201);
    const prompt = requests[1]?.prompt ?? "";
    expect(prompt).toContain("nível CEFR B2");
    expect(prompt).not.toContain("A1");
    expect(prompt).toContain("Der Zug kommt. Anna steigt ein.");
  });

  it("grava a pergunta, que aparece no texto, e passa as anteriores para a IA", async () => {
    const created = await createText();
    replies.push(JSON.stringify(aiQuestion));
    const question = questionSchema.parse((await postQuestion(created.id)).json());
    expect(question).toMatchObject({ textId: created.id, answer: 0, picked: null });

    replies.push(JSON.stringify({ ...aiQuestion, q: "Was kommt?" }));
    await postQuestion(created.id);
    expect(requests[2]?.prompt).toContain("- Wer steigt ein?");

    const detail = textDetailSchema.parse(
      (await app.inject({ url: `/texts/${created.id}`, headers: auth })).json(),
    );
    expect(detail.questions.map((q) => q.question)).toEqual(["Wer steigt ein?", "Was kommt?"]);
    expect(detail.questionCount).toBe(2);
  });

  it("aceita perguntas sobre o texto de exemplo", async () => {
    const [sample] = await db.select({ id: texts.id }).from(texts);
    replies.push(JSON.stringify(aiQuestion));
    const res = await postQuestion(sample!.id);
    expect(res.statusCode).toBe(201);
    expect(requests[0]?.prompt).toContain("nível CEFR A2");
  });

  it(`para em 3 perguntas por texto`, async () => {
    const created = await createText();
    for (let i = 0; i < 3; i++) {
      replies.push(JSON.stringify(aiQuestion));
      expect((await postQuestion(created.id)).statusCode).toBe(201);
    }
    const res = await postQuestion(created.id);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: "question_limit" });
  });

  it("não grava resposta nula como alternativa 0", async () => {
    const created = await createText();
    const bad = JSON.stringify({ ...aiQuestion, answer: null });
    replies.push(bad, bad);
    expect((await postQuestion(created.id)).statusCode).toBe(502);
    expect(await db.$count(questions)).toBe(0);
  });

  it("responde 404 para texto inexistente", async () => {
    const res = await postQuestion("00000000-0000-4000-8000-0000000000ff");
    expect(res.statusCode).toBe(404);
  });
});

describe("sem chave da Anthropic", () => {
  it("responde 503 nas rotas de IA e mantém o histórico funcionando", async () => {
    const noAi = await buildApp({ authenticate: ownerAuth, webOrigins: [], db, ai: null });
    try {
      const res = await noAi.inject({
        method: "POST",
        url: "/ai/text",
        headers: auth,
        payload: { level: "A1", length: "short" },
      });
      expect(res.statusCode).toBe(503);
      expect(res.json()).toEqual({ error: "ai_not_configured" });
      expect((await noAi.inject({ url: "/texts", headers: auth })).statusCode).toBe(200);
    } finally {
      await noAi.close();
    }
  });
});

describe("erros da Anthropic", () => {
  const body = { level: "A2", length: "short" };

  it("separa conta sem créditos (esperar não resolve) de falha passageira", async () => {
    replies = [new AiRejectedError("Anthropic respondeu 400"), new AiUnavailableError("rede")];
    const rejected = await app.inject({
      method: "POST",
      url: "/ai/text",
      headers: auth,
      payload: body,
    });
    expect(rejected.statusCode).toBe(503);
    expect(rejected.json()).toEqual({ error: "ai_rejected" });

    const unavailable = await app.inject({
      method: "POST",
      url: "/ai/text",
      headers: auth,
      payload: body,
    });
    expect(unavailable.json()).toEqual({ error: "ai_unavailable" });
  });
});
