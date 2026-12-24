import {
  importRequestSchema,
  markWordRequestSchema,
  reviewRequestSchema,
  type ApiErrorBody,
} from "@lesen/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Db } from "../db/client.ts";
import { importWords, listVocab, markWord, reviewWord, unmarkWord } from "../db/vocab.ts";

const keyParams = z.object({ key: z.string().min(1) });

/** Um backup com milhares de palavras passa de 1 MB, o limite padrão do Fastify. */
const IMPORT_BODY_LIMIT = 8 * 1024 * 1024;

const send = (reply: FastifyReply, status: number, body: ApiErrorBody) =>
  reply.code(status).send(body);

function parse<T>(schema: z.ZodType<T>, data: unknown, reply: FastifyReply) {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  void send(reply, 400, { error: "invalid_request", message: z.prettifyError(result.error) });
  return null;
}

// A chave vem na URL codificada; o Fastify já entrega decodificada.
const keyOf = (request: FastifyRequest) => keyParams.parse(request.params).key;

export function registerVocabRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.get("/vocab", async (request) => ({ items: await listVocab(db, request.userId) }));

  app.put("/vocab", async (request, reply) => {
    const body = parse(markWordRequestSchema, request.body, reply);
    if (!body) return reply;
    return markWord(db, request.userId, body, new Date());
  });

  app.delete("/vocab/:key", async (request, reply) => {
    const removed = await unmarkWord(db, request.userId, keyOf(request));
    return removed ? reply.code(204).send() : send(reply, 404, { error: "not_found" });
  });

  app.post("/vocab/:key/review", async (request, reply) => {
    const body = parse(reviewRequestSchema, request.body, reply);
    if (!body) return reply;
    const outcome = await reviewWord(
      db,
      request.userId,
      keyOf(request),
      body.grade,
      body.today,
      new Date(),
    );
    if (outcome === "not_found") return send(reply, 404, { error: "not_found" });
    if (outcome === "not_learning") return send(reply, 409, { error: "not_learning" });
    return outcome;
  });

  app.post("/vocab/import", { bodyLimit: IMPORT_BODY_LIMIT }, async (request, reply) => {
    const body = parse(importRequestSchema, request.body, reply);
    if (!body) return reply;
    return importWords(db, request.userId, body.items);
  });
}
