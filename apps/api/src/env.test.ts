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

  it("deixa a IA desligada sem chave e usa os padrões", () => {
    const env = loadEnv({ ...base, ANTHROPIC_API_KEY: " ", ANTHROPIC_MODEL: "" });
    expect(env.anthropicApiKey).toBeUndefined();
    expect(env.anthropicModel).toBe("claude-opus-5-5");
    expect(env.aiLimits).toEqual({ textsPerHour: 10, questionsPerHour: 30 });
  });

  it("lê os limites de IA configurados", () => {
    const env = loadEnv({ ...base, AI_TEXTS_PER_HOUR: "3", AI_QUESTIONS_PER_HOUR: "12" });
    expect(env.aiLimits).toEqual({ textsPerHour: 3, questionsPerHour: 12 });
    expect(() => loadEnv({ ...base, AI_TEXTS_PER_HOUR: "0" })).toThrow(/AI_TEXTS_PER_HOUR/);
  });

  it("deixa a voz do servidor desligada sem credencial do Google", () => {
    const env = loadEnv({ ...base, GOOGLE_TTS_API_KEY: "", GOOGLE_TTS_CREDENTIALS: " " });
    expect(env.googleTts).toBeNull();
    expect(env.ttsCharsPerHour).toBe(20_000);
  });

  it("usa a chave de API, ou a conta de serviço quando as duas existem", () => {
    expect(loadEnv({ ...base, GOOGLE_TTS_API_KEY: "chave" }).googleTts).toEqual({
      apiKey: "chave",
    });
    const credentials = JSON.stringify({ client_email: "a@b.iam", private_key: "pem" });
    const env = loadEnv({
      ...base,
      GOOGLE_TTS_API_KEY: "chave",
      GOOGLE_TTS_CREDENTIALS: credentials,
    });
    expect(env.googleTts).toMatchObject({ serviceAccount: { client_email: "a@b.iam" } });
  });

  it("recusa credencial do Google malformada sem revelar o conteúdo", () => {
    const bad = () => loadEnv({ ...base, GOOGLE_TTS_CREDENTIALS: '{"private_key":"segredo"}' });
    expect(bad).toThrow(/GOOGLE_TTS_CREDENTIALS/);
    expect(bad).not.toThrow(/segredo/);
  });

  it("recusa token curto sem revelar o valor", () => {
    expect(() => loadEnv({ ...base, APP_TOKEN: "segredo" })).toThrow(/APP_TOKEN/);
    expect(() => loadEnv({ ...base, APP_TOKEN: "segredo" })).not.toThrow(/segredo/);
  });
});
