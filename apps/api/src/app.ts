import cors from "@fastify/cors";
import type { Me } from "@lesen/shared";
import Fastify from "fastify";
import type { Complete } from "./ai/complete.ts";
import { registerAuth, type Authenticate } from "./auth.ts";
import type { Db } from "./db/client.ts";
import { DEFAULT_AI_LIMITS, registerAiRoutes, type AiLimits } from "./routes/ai.ts";
import { registerPracticeRoutes } from "./routes/practice.ts";
import { registerTextRoutes } from "./routes/texts.ts";
import { DEFAULT_TTS_CHARS_PER_HOUR, registerTtsRoutes } from "./routes/tts.ts";
import type { Synthesize } from "./tts/google.ts";
import { registerVocabRoutes } from "./routes/vocab.ts";

export interface AppOptions {
  authenticate: Authenticate;
  webOrigins: string[];
  db: Db;
  /** Nulo quando não há chave da Anthropic: as rotas de IA respondem 503. */
  ai: Complete | null;
  limits?: AiLimits;
  /** Nulo sem credencial do Google: o app usa a voz do aparelho. */
  tts?: Synthesize | null;
  ttsCharsPerHour?: number;
  logger?: boolean;
}

export async function buildApp({
  authenticate,
  webOrigins,
  db,
  ai,
  limits = DEFAULT_AI_LIMITS,
  tts = null,
  ttsCharsPerHour = DEFAULT_TTS_CHARS_PER_HOUR,
  logger = false,
}: AppOptions) {
  const app = Fastify({ logger });

  await app.register(cors, {
    origin: webOrigins,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    exposedHeaders: ["retry-after"],
  });

  // Não consulta o banco: o health check do Render manteria o Neon sempre acordado.
  app.get("/health", async () => ({ status: "ok" }));

  // Tudo que for registrado aqui dentro exige autenticação.
  await app.register(async (secured) => {
    registerAuth(secured, authenticate);
    secured.get("/me", async (request): Promise<Me> => ({ userId: request.userId }));
    registerTextRoutes(secured, { db });
    registerVocabRoutes(secured, { db });
    registerPracticeRoutes(secured, { db });
    registerTtsRoutes(secured, { db, tts, charsPerHour: ttsCharsPerHour });
    await secured.register(async (aiScope) => registerAiRoutes(aiScope, { db, ai, limits }));
  });

  return app;
}
