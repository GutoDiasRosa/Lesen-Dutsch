import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiError, apiGet, apiPost, isUnauthorized } from "./api.ts";

const schema = z.object({ ok: z.boolean() });
const options = { token: "abc", baseUrl: "http://api.test/" };
const respond = (body: unknown, status = 200, headers: Record<string, string> = {}) => {
  const mock = vi.fn(async () => Response.json(body, { status, headers }));
  vi.stubGlobal("fetch", mock);
  return mock;
};

afterEach(() => vi.unstubAllGlobals());

describe("apiGet", () => {
  it("envia o token e devolve a resposta validada", async () => {
    const mock = respond({ ok: true });
    await expect(apiGet("/me", schema, options)).resolves.toEqual({ ok: true });
    expect(mock).toHaveBeenCalledWith(
      "http://api.test/me",
      expect.objectContaining({ headers: { authorization: "Bearer abc" } }),
    );
  });

  it("distingue 401 dos outros erros", async () => {
    respond({}, 401);
    expect(isUnauthorized(await apiGet("/me", schema, options).catch((e) => e))).toBe(true);
    respond({}, 500);
    expect(isUnauthorized(await apiGet("/me", schema, options).catch((e) => e))).toBe(false);
  });

  it("recusa resposta fora do formato", async () => {
    respond({ ok: "sim" });
    await expect(apiGet("/me", schema, options)).rejects.toThrow();
  });
});

describe("apiPost", () => {
  it("manda o corpo em JSON com o token", async () => {
    const mock = respond({ ok: true }, 201);
    await expect(apiPost("/ai/text", { level: "A1" }, schema, options)).resolves.toEqual({
      ok: true,
    });
    expect(mock).toHaveBeenCalledWith(
      "http://api.test/ai/text",
      expect.objectContaining({
        method: "POST",
        body: '{"level":"A1"}',
        headers: { authorization: "Bearer abc", "content-type": "application/json" },
      }),
    );
  });

  it("lê o código do erro e o Retry-After", async () => {
    respond({ error: "rate_limited" }, 429, { "retry-after": "120" });
    const error = await apiPost("/ai/text", {}, schema, options).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 429, code: "rate_limited", retryAfter: 120 });
  });

  it("aguenta erro sem corpo JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Bad Gateway", { status: 502 })),
    );
    const error = await apiPost("/ai/text", {}, schema, options).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 502, code: undefined, retryAfter: undefined });
  });
});
