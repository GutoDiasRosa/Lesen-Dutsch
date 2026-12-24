import { ttsRequestSchema, type ApiErrorBody, type TtsStatus } from "@lesen/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import type { Db } from "../db/client.ts";
import { secondsUntilFree } from "../db/repo.ts";
import { audioKey, findAudio, saveAudio, ttsUsageLastHour } from "../db/tts.ts";
import { TtsUnavailableError, type Synthesize } from "../tts/google.ts";

/** Caracteres novos por hora. Uma frase tem uns 60; um texto inteiro, uns 800. */
export const DEFAULT_TTS_CHARS_PER_HOUR = 20_000;

interface Deps {
  db: Db;
  /** Nulo sem credencial do Google: só o que já está guardado toca. */
  tts: Synthesize | null;
  charsPerHour: number;
}

const send = (reply: FastifyReply, status: number, body: ApiErrorBody) =>
  reply.code(status).send(body);

const sendAudio = (reply: FastifyReply, audio: Buffer) =>
  reply
    .header("content-type", "audio/mpeg")
    // O mesmo pedido sempre gera o mesmo áudio.
    .header("cache-control", "private, max-age=31536000, immutable")
    .send(audio);

export function registerTtsRoutes(app: FastifyInstance, { db, tts, charsPerHour }: Deps) {
  app.get("/tts", async (): Promise<TtsStatus> => ({ enabled: !!tts }));

  app.post("/tts", async (request, reply) => {
    const parsed = ttsRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return send(reply, 400, { error: "invalid_request", message: z.prettifyError(parsed.error) });
    }
    const { text, voice } = parsed.data;
    const key = audioKey(voice, text);

    const cached = await findAudio(db, key);
    if (cached) return sendAudio(reply, cached);
    if (!tts) return send(reply, 503, { error: "tts_not_configured" });

    const now = new Date();
    const usage = await ttsUsageLastHour(db, request.userId, now);
    if (usage.count + text.length > charsPerHour) {
      void reply.header("retry-after", String(secondsUntilFree(usage, now)));
      return send(reply, 429, { error: "rate_limited" });
    }

    let audio: Buffer;
    try {
      audio = await tts(text, voice);
    } catch (err) {
      if (!(err instanceof TtsUnavailableError)) throw err;
      request.log.warn({ err }, "o Google não gerou o áudio");
      return send(reply, 503, { error: "tts_unavailable" });
    }
    await saveAudio(db, { key, voice, text, audio, userId: request.userId });
    return sendAudio(reply, audio);
  });
}
