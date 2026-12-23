import cors from "@fastify/cors";
import type { Me } from "@lesen/shared";
import Fastify from "fastify";
import { registerAuth, type Authenticate } from "./auth.ts";

export interface AppOptions {
  authenticate: Authenticate;
  webOrigins: string[];
  logger?: boolean;
}

export async function buildApp({ authenticate, webOrigins, logger = false }: AppOptions) {
  const app = Fastify({ logger });

  await app.register(cors, {
    origin: webOrigins,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  });

  // Não consulta o banco: o health check do Render manteria o Neon sempre acordado.
  app.get("/health", async () => ({ status: "ok" }));

  // Tudo que for registrado aqui dentro exige autenticação.
  await app.register(async (secured) => {
    registerAuth(secured, authenticate);
    secured.get("/me", async (request): Promise<Me> => ({ userId: request.userId }));
  });

  return app;
}
