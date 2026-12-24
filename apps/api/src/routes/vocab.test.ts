import { importResultSchema, vocabListSchema, vocabWordSchema } from "@lesen/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app.ts";
import { fixedTokenAuth, OWNER_ID } from "../auth.ts";
import { vocabulary } from "../db/schema.ts";
import { createTestDb } from "../test/db.ts";

const token = "token-de-teste-bem-comprido";
const auth = { authorization: `Bearer ${token}` };

const { db, close } = await createTestDb(OWNER_ID);
const app = await buildApp({
  authenticate: fixedTokenAuth(token, OWNER_ID),
  webOrigins: [],
  db,
  ai: null,
});
afterAll(async () => {
  await app.close();
  await close();
});
beforeEach(async () => {
  await db.delete(vocabulary);
});

const put = (payload: object) =>
  app.inject({ method: "PUT", url: "/vocab", headers: auth, payload });
const list = async () =>
  vocabListSchema.parse((await app.inject({ url: "/vocab", headers: auth })).json()).items;

describe("rotas de vocabulário", () => {
  it("exige o token", async () => {
    expect((await app.inject({ url: "/vocab" })).statusCode).toBe(401);
  });

  it("marca, lista e desmarca, com trema e barra na chave", async () => {
    const res = await put({ lemma: "Ärger/Zorn", gloss: "raiva", status: "learning" });
    expect(res.statusCode).toBe(200);
    expect(vocabWordSchema.parse(res.json()).lemmaKey).toBe("ärger/zorn");
    expect(await list()).toHaveLength(1);

    const url = `/vocab/${encodeURIComponent("ärger/zorn")}`;
    expect((await app.inject({ method: "DELETE", url, headers: auth })).statusCode).toBe(204);
    expect((await app.inject({ method: "DELETE", url, headers: auth })).statusCode).toBe(404);
    expect(await list()).toEqual([]);
  });

  it("recusa corpo inválido com 400", async () => {
    const res = await put({ lemma: " ", status: "talvez" });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: "invalid_request" });
  });

  it("revisa e responde 409 para palavra fora de Estou aprendendo (bug 6)", async () => {
    await put({ lemma: "lesen", gloss: "ler", status: "learning" });
    const review = (grade: string) =>
      app.inject({
        method: "POST",
        url: "/vocab/lesen/review",
        headers: auth,
        payload: { grade, today: "2026-12-24" },
      });

    const ok = await review("easy");
    expect(ok.statusCode).toBe(200);
    expect(vocabWordSchema.parse(ok.json())).toMatchObject({ step: 1, dueOn: "2026-12-27" });

    await put({ lemma: "lesen", status: "known" });
    const blocked = await review("easy");
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json()).toEqual({ error: "not_learning" });
  });

  it("importar o mesmo JSON duas vezes não duplica nem perde progresso", async () => {
    const items = [
      {
        lemma: "der Bahnhof",
        gloss: "a estação",
        status: "learning",
        step: 2,
        dueOn: "2026-12-30",
        reps: 3,
        lapses: 1,
        markedAt: "2026-12-01T12:00:00.000Z",
        updatedAt: "2026-12-10T12:00:00.000Z",
      },
    ];
    const send = async () =>
      importResultSchema.parse(
        (
          await app.inject({
            method: "POST",
            url: "/vocab/import",
            headers: auth,
            payload: { items },
          })
        ).json(),
      );

    expect(await send()).toEqual({ inserted: 1, updated: 0, unchanged: 0 });
    const first = await list();
    expect(await send()).toEqual({ inserted: 0, updated: 0, unchanged: 1 });
    expect(await list()).toEqual(first);
    expect(first[0]).toMatchObject({ step: 2, reps: 3, lapses: 1 });
  });
});
