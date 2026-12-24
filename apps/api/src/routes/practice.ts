import {
  answerQuestionRequestSchema,
  dictationAttemptRequestSchema,
  type ApiErrorBody,
} from "@lesen/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import type { Db } from "../db/client.ts";
import { answerQuestion, getStats, latestRound, recordAttempt } from "../db/practice.ts";
import { findText } from "../db/repo.ts";

const idParams = z.object({ id: z.uuid() });

const send = (reply: FastifyReply, status: number, body: ApiErrorBody) =>
  reply.code(status).send(body);

function parse<T>(schema: z.ZodType<T>, data: unknown, reply: FastifyReply) {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  void send(reply, 400, { error: "invalid_request", message: z.prettifyError(result.error) });
  return null;
}

/** Perguntas respondidas, ditado e placar. */
export function registerPracticeRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.get("/stats", async (request) => getStats(db, request.userId));

  app.post("/questions/:id/answer", async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return send(reply, 404, { error: "not_found" });
    const body = parse(answerQuestionRequestSchema, request.body, reply);
    if (!body) return reply;
    const outcome = await answerQuestion(
      db,
      request.userId,
      params.data.id,
      body.picked,
      new Date(),
    );
    if (outcome === "not_found") return send(reply, 404, { error: "not_found" });
    if (outcome === "invalid_option") return send(reply, 400, { error: "invalid_request" });
    return outcome;
  });

  app.get("/texts/:id/dictation", async (request, reply) => {
    const params = idParams.safeParse(request.params);
    const text = params.success ? await findText(db, request.userId, params.data.id) : null;
    if (!text) return send(reply, 404, { error: "not_found" });
    return latestRound(db, request.userId, text.id);
  });

  app.post("/dictation/attempts", async (request, reply) => {
    const body = parse(dictationAttemptRequestSchema, request.body, reply);
    if (!body) return reply;
    const outcome = await recordAttempt(db, request.userId, body);
    if (outcome === "not_found") return send(reply, 404, { error: "not_found" });
    if (outcome === "invalid_sentence") return send(reply, 400, { error: "invalid_request" });
    if (outcome === "round_conflict") return send(reply, 409, { error: "round_conflict" });
    return reply.code(outcome.counted ? 201 : 200).send(outcome);
  });
}
