import type { ApiErrorBody, TextDetail, TextList } from "@lesen/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../db/client.ts";
import { findText, listTexts } from "../db/repo.ts";

const idParams = z.object({ id: z.uuid() });

export function registerTextRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.get("/texts", async (request): Promise<TextList> => listTexts(db, request.userId));

  app.get("/texts/:id", async (request, reply): Promise<TextDetail | ApiErrorBody> => {
    const params = idParams.safeParse(request.params);
    const text = params.success ? await findText(db, request.userId, params.data.id) : null;
    if (!text) return reply.code(404).send({ error: "not_found" });
    return text;
  });
}
