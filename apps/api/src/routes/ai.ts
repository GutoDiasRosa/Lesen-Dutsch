import {
  createQuestionRequestSchema,
  createTextRequestSchema,
  QUESTIONS_PER_TEXT,
  TEXT_LENGTHS,
  type ApiErrorBody,
} from "@lesen/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Complete } from "../ai/complete.ts";
import {
  AiInvalidOutputError,
  AiRefusedError,
  AiRejectedError,
  AiUnavailableError,
} from "../ai/errors.ts";
import { generateQuestion, generateText } from "../ai/generate.ts";
import type { Db } from "../db/client.ts";
import {
  findText,
  insertQuestion,
  insertText,
  pickPromptWords,
  questionUsageLastHour,
  secondsUntilFree,
  textUsageLastHour,
  type Usage,
} from "../db/repo.ts";

export interface AiLimits {
  textsPerHour: number;
  questionsPerHour: number;
}

export const DEFAULT_AI_LIMITS: AiLimits = { textsPerHour: 10, questionsPerHour: 30 };

interface Deps {
  db: Db;
  ai: Complete | null;
  limits: AiLimits;
}

const send = (reply: FastifyReply, status: number, body: ApiErrorBody) =>
  reply.code(status).send(body);

function parseBody<T>(schema: z.ZodType<T>, request: FastifyRequest, reply: FastifyReply) {
  const result = schema.safeParse(request.body);
  if (result.success) return result.data;
  void send(reply, 400, { error: "invalid_request", message: z.prettifyError(result.error) });
  return null;
}

function overLimit(reply: FastifyReply, usage: Usage, limit: number, now: Date) {
  if (usage.count < limit) return false;
  void reply.header("retry-after", String(secondsUntilFree(usage, now)));
  void send(reply, 429, { error: "rate_limited" });
  return true;
}

export function registerAiRoutes(app: FastifyInstance, { db, ai, limits }: Deps) {
  app.addHook("preHandler", async (_request, reply) => {
    if (!ai) return send(reply, 503, { error: "ai_not_configured" });
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AiInvalidOutputError) {
      request.log.warn({ err: error }, "a IA devolveu uma resposta inválida");
      return send(reply, 502, { error: "ai_invalid_output" });
    }
    if (error instanceof AiRefusedError) return send(reply, 422, { error: "ai_refused" });
    if (error instanceof AiRejectedError) {
      request.log.error({ err: error }, "a Anthropic recusou o pedido; confira créditos e chave");
      return send(reply, 503, { error: "ai_rejected" });
    }
    if (error instanceof AiUnavailableError) {
      request.log.error({ err: error }, "não deu para falar com a Anthropic");
      return send(reply, 503, { error: "ai_unavailable" });
    }
    throw error;
  });

  const onRetry = (request: FastifyRequest) => (reason: unknown) =>
    request.log.warn({ err: reason }, "resposta da IA fora do formato; tentando de novo");

  app.post("/ai/text", async (request, reply) => {
    const body = parseBody(createTextRequestSchema, request, reply);
    if (!body || !ai) return reply;
    const now = new Date();
    const usage = await textUsageLastHour(db, request.userId, now);
    if (overLimit(reply, usage, limits.textsPerHour, now)) return reply;

    const today = body.today ?? now.toISOString().slice(0, 10);
    const learningWords = await pickPromptWords(db, request.userId, today);
    const generated = await generateText(
      ai,
      {
        level: body.level,
        sentenceCount: TEXT_LENGTHS[body.length],
        topic: body.topic,
        learningWords,
      },
      { onRetry: onRetry(request) },
    );
    const text = await insertText(db, {
      userId: request.userId,
      level: body.level,
      topic: body.topic,
      ...generated,
    });
    return reply.code(201).send(text);
  });

  app.post("/ai/question", async (request, reply) => {
    const body = parseBody(createQuestionRequestSchema, request, reply);
    if (!body || !ai) return reply;
    const text = await findText(db, request.userId, body.textId);
    if (!text) return send(reply, 404, { error: "not_found" });
    if (text.questions.length >= QUESTIONS_PER_TEXT) {
      return send(reply, 409, { error: "question_limit" });
    }
    const now = new Date();
    const usage = await questionUsageLastHour(db, request.userId, now);
    if (overLimit(reply, usage, limits.questionsPerHour, now)) return reply;

    const generated = await generateQuestion(
      ai,
      {
        level: text.level, // do texto, nunca do pedido (bug 2 do protótipo)
        title: text.title,
        sentences: text.sentences.map((s) => s.de),
        previous: text.questions.map((q) => q.question),
      },
      { onRetry: onRetry(request) },
    );
    const question = await insertQuestion(db, {
      userId: request.userId,
      textId: text.id,
      ...generated,
    });
    return reply.code(201).send(question);
  });
}
