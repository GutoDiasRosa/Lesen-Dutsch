import {
  dictationAttemptResultSchema,
  dictationRoundSchema,
  questionSchema,
  statsSchema,
} from "@lesen/shared";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app.ts";
import { fixedTokenAuth, OWNER_ID } from "../auth.ts";
import { ensureSampleText, insertQuestion, listTexts } from "../db/repo.ts";
import { dictationAttempts, questions, texts } from "../db/schema.ts";
import { createTestDb } from "../test/db.ts";

const OTHER_ID = "00000000-0000-4000-8000-000000000002";
const token = "token-de-teste-bem-comprido";
const otherToken = "outro-token-de-teste-comprido";
const auth = { authorization: `Bearer ${token}` };
const otherAuth = { authorization: `Bearer ${otherToken}` };

const { db, close } = await createTestDb(OWNER_ID, OTHER_ID);
const owner = fixedTokenAuth(token, OWNER_ID);
const other = fixedTokenAuth(otherToken, OTHER_ID);
const app = await buildApp({
  authenticate: async (req) => (await owner(req)) ?? other(req),
  webOrigins: [],
  db,
  ai: null,
});
afterAll(async () => {
  await app.close();
  await close();
});

let textId = "";
beforeEach(async () => {
  await db.delete(dictationAttempts);
  await db.delete(questions);
  await db.delete(texts);
  await ensureSampleText(db, OWNER_ID);
  textId = (await listTexts(db, OWNER_ID)).items[0]!.id;
});

const stats = async () =>
  statsSchema.parse((await app.inject({ url: "/stats", headers: auth })).json());
const attempt = (payload: object, headers = auth) =>
  app.inject({
    method: "POST",
    url: "/dictation/attempts",
    headers,
    payload: { textId, ...payload },
  });
const round = async () =>
  dictationRoundSchema.parse(
    (await app.inject({ url: `/texts/${textId}/dictation`, headers: auth })).json(),
  );

describe("ditado", () => {
  it("recarregar e conferir de novo não conta a mesma frase duas vezes", async () => {
    const roundId = randomUUID();
    const first = await attempt({
      roundId,
      sentenceIndex: 0,
      answer: "Lena wacht um sieben Uhr auf.",
    });
    expect(first.statusCode).toBe(201);
    expect(dictationAttemptResultSchema.parse(first.json())).toMatchObject({
      counted: true,
      attempt: { accuracy: 100 },
    });

    // Mesmo pedido de novo (página recarregada), agora com resposta pior: vale a primeira.
    const again = await attempt({ roundId, sentenceIndex: 0, answer: "Lena schläft." });
    expect(again.statusCode).toBe(200);
    expect(dictationAttemptResultSchema.parse(again.json())).toMatchObject({
      counted: false,
      attempt: { accuracy: 100, answer: "Lena wacht um sieben Uhr auf." },
    });

    expect((await stats()).dictation).toEqual({ attempts: 1, accuracy: 100 });
    expect((await round()).attempts).toHaveLength(1);
  });

  it("Mostrar resposta sem tentar vale 0%, e a média do placar conta isso", async () => {
    const roundId = randomUUID();
    await attempt({ roundId, sentenceIndex: 0, answer: "Lena wacht um sieben Uhr auf." });
    const shown = await attempt({ roundId, sentenceIndex: 1, revealed: true });
    expect(dictationAttemptResultSchema.parse(shown.json()).attempt).toMatchObject({
      accuracy: 0,
      revealed: true,
    });
    expect((await stats()).dictation).toEqual({ attempts: 2, accuracy: 50 });
  });

  it("a nota é calculada no servidor com as opções de trema", async () => {
    const roundId = randomUUID();
    const res = await attempt({
      roundId,
      sentenceIndex: 2,
      answer: "Danach fahrt sie mit dem Fahrrad zur Arbeit",
      lenientUmlauts: true,
    });
    expect(dictationAttemptResultSchema.parse(res.json()).attempt.accuracy).toBe(100);
  });

  it("devolve a rodada mais recente; Refazer começa outra", async () => {
    expect(await round()).toEqual({ roundId: null, attempts: [] });
    const first = randomUUID();
    await attempt({ roundId: first, sentenceIndex: 0, answer: "Lena" });
    const second = randomUUID();
    await attempt({ roundId: second, sentenceIndex: 3, revealed: true });
    const latest = await round();
    expect(latest.roundId).toBe(second);
    expect(latest.attempts.map((a) => a.sentenceIndex)).toEqual([3]);
  });

  it("recusa frase que não existe, resposta vazia e rodada de outro usuário", async () => {
    const roundId = randomUUID();
    expect((await attempt({ roundId, sentenceIndex: 99, answer: "x" })).statusCode).toBe(400);
    expect((await attempt({ roundId, sentenceIndex: 0, answer: "  " })).statusCode).toBe(400);

    await attempt({ roundId, sentenceIndex: 0, answer: "Lena" });
    await ensureSampleText(db, OTHER_ID);
    const otherText = (await listTexts(db, OTHER_ID)).items[0]!.id;
    const stolen = await attempt(
      { textId: otherText, roundId, sentenceIndex: 1, answer: "x" },
      otherAuth,
    );
    expect(stolen.statusCode).toBe(409);
    expect(stolen.json()).toEqual({ error: "round_conflict" });
  });

  it("não mostra o ditado do texto de outro usuário", async () => {
    const res = await app.inject({ url: `/texts/${textId}/dictation`, headers: otherAuth });
    expect(res.statusCode).toBe(404);
  });
});

describe("perguntas", () => {
  const ask = () =>
    insertQuestion(db, {
      userId: OWNER_ID,
      textId,
      question: "Wann wacht Lena auf?",
      questionPt: "Quando Lena acorda?",
      options: ["Um sechs", "Um sieben", "Um acht", "Um neun"],
      answer: 1,
      explainDe: "Um sieben Uhr.",
      explainPt: "Às sete.",
    });
  const answer = (id: string, picked: number, headers = auth) =>
    app.inject({ method: "POST", url: `/questions/${id}/answer`, headers, payload: { picked } });

  it("vale a primeira resposta e o placar conta acertos", async () => {
    const q = await ask();
    const first = await answer(q.id, 0);
    expect(questionSchema.parse(first.json()).picked).toBe(0);
    const second = await answer(q.id, 1);
    expect(questionSchema.parse(second.json()).picked).toBe(0);

    const right = await ask();
    await answer(right.id, 1);
    expect((await stats()).questions).toEqual({ answered: 2, right: 1 });
  });

  it("recusa alternativa inexistente e pergunta de outro usuário", async () => {
    const q = await ask();
    expect((await answer(q.id, 4)).statusCode).toBe(400);
    expect((await answer(q.id, 0, otherAuth)).statusCode).toBe(404);
    expect((await answer("nao-e-uuid", 0)).statusCode).toBe(404);
  });

  it("placar começa vazio", async () => {
    expect(await stats()).toEqual({
      dictation: { attempts: 0, accuracy: null },
      questions: { answered: 0, right: 0 },
    });
  });
});
