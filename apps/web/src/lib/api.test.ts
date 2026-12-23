import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { apiGet, isUnauthorized } from "./api.ts";

const schema = z.object({ ok: z.boolean() });
const options = { token: "abc", baseUrl: "http://api.test/" };
const respond = (body: unknown, status = 200) => {
  const mock = vi.fn(async () => Response.json(body, { status }));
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
