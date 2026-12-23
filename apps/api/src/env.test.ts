import { describe, expect, it } from "vitest";
import { loadEnv } from "./env.ts";

const base = { APP_TOKEN: "x".repeat(24), DATABASE_URL: "postgres://u:p@localhost:5432/d" };

describe("loadEnv", () => {
  it("usa DATABASE_URL nas migrations quando a direta está vazia", () => {
    expect(loadEnv({ ...base, DATABASE_URL_DIRECT: "" }).migrationUrl).toBe(base.DATABASE_URL);
  });

  it("prefere a conexão direta nas migrations", () => {
    const direct = "postgres://u:p@direct:5432/d";
    const env = loadEnv({ ...base, DATABASE_URL_DIRECT: direct });
    expect(env.migrationUrl).toBe(direct);
    expect(env.databaseUrl).toBe(base.DATABASE_URL);
  });

  it("normaliza a lista de origens", () => {
    const env = loadEnv({ ...base, WEB_ORIGINS: "https://a.app/, http://localhost:5173" });
    expect(env.webOrigins).toEqual(["https://a.app", "http://localhost:5173"]);
  });

  it("recusa token curto sem revelar o valor", () => {
    expect(() => loadEnv({ ...base, APP_TOKEN: "segredo" })).toThrow(/APP_TOKEN/);
    expect(() => loadEnv({ ...base, APP_TOKEN: "segredo" })).not.toThrow(/segredo/);
  });
});
