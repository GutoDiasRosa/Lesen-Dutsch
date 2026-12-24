import { afterAll, describe, expect, it } from "vitest";
import { buildApp } from "./app.ts";
import { fixedTokenAuth, OWNER_ID } from "./auth.ts";
import { createTestDb } from "./test/db.ts";

const token = "token-de-teste-bem-comprido";
const origin = "https://lesen.example";
const { db, close } = await createTestDb(OWNER_ID);
const app = await buildApp({
  authenticate: fixedTokenAuth(token),
  webOrigins: [origin],
  db,
  ai: null,
});
afterAll(async () => {
  await app.close();
  await close();
});

describe("autenticação", () => {
  it("deixa /health público", async () => {
    expect((await app.inject("/health")).statusCode).toBe(200);
  });

  it.each([undefined, "Bearer errado", token])("recusa /me com authorization %s", async (value) => {
    const headers = value ? { authorization: value } : {};
    expect((await app.inject({ url: "/me", headers })).statusCode).toBe(401);
  });

  it("identifica o usuário pelo token", async () => {
    const res = await app.inject({ url: "/me", headers: { authorization: `Bearer ${token}` } });
    expect(res.json()).toEqual({ userId: OWNER_ID });
  });
});

describe("CORS", () => {
  const preflight = (from: string) =>
    app.inject({
      method: "OPTIONS",
      url: "/me",
      headers: {
        origin: from,
        "access-control-request-method": "GET",
        "access-control-request-headers": "authorization",
      },
    });

  it("libera a origem configurada, sem exigir token no preflight", async () => {
    const res = await preflight(origin);
    expect(res.statusCode).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe(origin);
  });

  it("não libera outras origens", async () => {
    const res = await preflight("https://outro.example");
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("mantém o cabeçalho de CORS no 401, para o front conseguir lê-lo", async () => {
    const res = await app.inject({ url: "/me", headers: { origin } });
    expect(res.statusCode).toBe(401);
    expect(res.headers["access-control-allow-origin"]).toBe(origin);
  });
});
