import { ttsStatusSchema } from "@lesen/shared";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.ts";
import { fixedTokenAuth, OWNER_ID } from "../auth.ts";
import { ttsAudio } from "../db/schema.ts";
import { createTestDb } from "../test/db.ts";
import { TtsUnavailableError, type Synthesize } from "../tts/google.ts";

const token = "token-de-teste-bem-comprido";
const auth = { authorization: `Bearer ${token}` };
const { db, close } = await createTestDb(OWNER_ID);

const synthesize = vi.fn<Synthesize>(async (text) => Buffer.from(`mp3:${text}`));
const build = (tts: Synthesize | null, ttsCharsPerHour = 1000) =>
  buildApp({
    authenticate: fixedTokenAuth(token, OWNER_ID),
    webOrigins: [],
    db,
    ai: null,
    tts,
    ttsCharsPerHour,
  });
const app = await build(synthesize);
const off = await build(null);
afterAll(async () => {
  await app.close();
  await off.close();
  await close();
});

beforeEach(async () => {
  await db.delete(ttsAudio);
  synthesize.mockClear();
});

const speak = (
  target = app,
  payload: object = { text: "Guten Morgen.", voice: "de-DE-Chirp3-HD-Kore" },
) => target.inject({ method: "POST", url: "/tts", headers: auth, payload });

describe("POST /tts", () => {
  it("gera o MP3 uma vez e depois devolve o guardado", async () => {
    const first = await speak();
    expect(first.statusCode).toBe(200);
    expect(first.headers["content-type"]).toBe("audio/mpeg");
    expect(first.rawPayload.toString()).toBe("mp3:Guten Morgen.");

    // Espaços nas pontas não geram outro áudio.
    const again = await speak(app, { text: "  Guten Morgen. ", voice: "de-DE-Chirp3-HD-Kore" });
    expect(again.rawPayload.toString()).toBe("mp3:Guten Morgen.");
    expect(synthesize).toHaveBeenCalledTimes(1);

    // Outra voz é outro áudio.
    await speak(app, { text: "Guten Morgen.", voice: "de-DE-Chirp3-HD-Charon" });
    expect(synthesize).toHaveBeenCalledTimes(2);
  });

  it("sem credencial do Google, toca o guardado e responde 503 para o resto", async () => {
    await speak(); // guardado pelo app com voz
    expect((await speak(off)).statusCode).toBe(200);
    const missing = await speak(off, { text: "Neu.", voice: "de-DE-Chirp3-HD-Kore" });
    expect(missing.statusCode).toBe(503);
    expect(missing.json()).toEqual({ error: "tts_not_configured" });
  });

  it("recusa voz fora da lista, texto vazio e texto longo demais", async () => {
    expect((await speak(app, { text: "Hallo", voice: "en-US-Chirp3-HD-Kore" })).statusCode).toBe(
      400,
    );
    expect((await speak(app, { text: "  ", voice: "de-DE-Chirp3-HD-Kore" })).statusCode).toBe(400);
    const long = "a".repeat(601);
    expect((await speak(app, { text: long, voice: "de-DE-Chirp3-HD-Kore" })).statusCode).toBe(400);
    expect(synthesize).not.toHaveBeenCalled();
  });

  it("limita os caracteres novos por hora, mas não o que já está guardado", async () => {
    const limited = await build(synthesize, 20);
    const say = (text: string) => speak(limited, { text, voice: "de-DE-Chirp3-HD-Kore" });
    expect((await say("Zwölf Zeichen")).statusCode).toBe(200); // 13 caracteres
    const over = await say("Noch zehn!");
    expect(over.statusCode).toBe(429);
    expect(Number(over.headers["retry-after"])).toBeGreaterThan(0);
    expect((await say("Zwölf Zeichen")).statusCode).toBe(200); // do cache
    await limited.close();
  });

  it("falha do Google vira 503 tts_unavailable e nada é guardado", async () => {
    synthesize.mockRejectedValueOnce(new TtsUnavailableError("o Google respondeu 500"));
    const res = await speak();
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ error: "tts_unavailable" });
    expect(await db.select().from(ttsAudio)).toHaveLength(0);
  });

  it("exige o token", async () => {
    const res = await app.inject({ method: "POST", url: "/tts", payload: {} });
    expect(res.statusCode).toBe(401);
  });
});

describe("GET /tts", () => {
  it("diz se a voz do servidor está ligada", async () => {
    const on = await app.inject({ url: "/tts", headers: auth });
    expect(ttsStatusSchema.parse(on.json())).toEqual({ enabled: true });
    const disabled = await off.inject({ url: "/tts", headers: auth });
    expect(disabled.json()).toEqual({ enabled: false });
  });
});
