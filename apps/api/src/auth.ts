import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";

/**
 * Única camada que sabe como o usuário é identificado. Para trocar o token fixo
 * por um provedor de login, basta passar outro `Authenticate` para `registerAuth`.
 */
export type Authenticate = (request: FastifyRequest) => Promise<string | null>;

declare module "fastify" {
  interface FastifyRequest {
    userId: string;
  }
}

export const OWNER_ID = "00000000-0000-4000-8000-000000000001";

const digest = (s: string) => createHash("sha256").update(s).digest();

export function fixedTokenAuth(appToken: string, userId = OWNER_ID): Authenticate {
  const expected = digest(appToken);
  return async (request) => {
    const token = /^Bearer (.+)$/i.exec(request.headers.authorization ?? "")?.[1];
    return token && timingSafeEqual(digest(token), expected) ? userId : null;
  };
}

export function registerAuth(app: FastifyInstance, authenticate: Authenticate) {
  app.decorateRequest("userId", "");
  app.addHook("onRequest", async (request, reply) => {
    const userId = await authenticate(request);
    if (!userId) return reply.code(401).send({ error: "unauthorized" });
    request.userId = userId;
  });
}
