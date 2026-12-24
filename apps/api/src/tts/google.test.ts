import { createPublicKey, createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { googleSynthesize, parseServiceAccount, TtsUnavailableError } from "./google.ts";

const mp3 = Buffer.from("ID3-fake-mp3");
const audioResponse = () =>
  new Response(JSON.stringify({ audioContent: mp3.toString("base64") }), { status: 200 });

describe("googleSynthesize", () => {
  it("manda o texto, a voz e a chave de API no cabeçalho, e decodifica o MP3", async () => {
    const fetch = vi.fn(async () => audioResponse());
    const synthesize = googleSynthesize({ apiKey: "chave-falsa" }, { fetch });

    expect(await synthesize("Guten Morgen.", "de-DE-Chirp3-HD-Kore")).toEqual(mp3);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://texttospeech.googleapis.com/v1/text:synthesize");
    expect(url).not.toContain("chave-falsa"); // a chave nunca vai na URL
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("chave-falsa");
    expect(JSON.parse(init.body as string)).toEqual({
      input: { text: "Guten Morgen." },
      voice: { languageCode: "de-DE", name: "de-DE-Chirp3-HD-Kore" },
      audioConfig: { audioEncoding: "MP3" },
    });
  });

  it("tenta de novo uma vez em erro passageiro", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("ocupado", { status: 503 }))
      .mockResolvedValueOnce(audioResponse());
    const synthesize = googleSynthesize({ apiKey: "k" }, { fetch });
    expect(await synthesize("Hallo", "de-DE-Chirp3-HD-Kore")).toEqual(mp3);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("vira TtsUnavailableError em recusa, falha de rede ou resposta sem áudio", async () => {
    const rejected = googleSynthesize(
      { apiKey: "k" },
      { fetch: async () => new Response("API key not valid", { status: 400 }) },
    );
    await expect(rejected("Hallo", "de-DE-Chirp3-HD-Kore")).rejects.toThrow(
      /respondeu 400: API key not valid/,
    );

    const offline = googleSynthesize(
      { apiKey: "k" },
      {
        fetch: async () => {
          throw new TypeError("fetch failed");
        },
      },
    );
    await expect(offline("Hallo", "de-DE-Chirp3-HD-Kore")).rejects.toBeInstanceOf(
      TtsUnavailableError,
    );

    const empty = googleSynthesize({ apiKey: "k" }, { fetch: async () => Response.json({}) });
    await expect(empty("Hallo", "de-DE-Chirp3-HD-Kore")).rejects.toThrow(/não devolveu áudio/);
  });

  it("com conta de serviço, assina o JWT, usa o token e guarda até perto de vencer", async () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const account = parseServiceAccount(
      JSON.stringify({
        client_email: "tts@projeto.iam.gserviceaccount.com",
        private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
      }),
    );
    let clock = 1_000_000_000_000;
    const assertions: string[] = [];
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "https://oauth2.googleapis.com/token") {
        assertions.push(new URLSearchParams(init?.body as URLSearchParams).get("assertion")!);
        return Response.json({ access_token: `token-${assertions.length}`, expires_in: 3600 });
      }
      return audioResponse();
    });
    const synthesize = googleSynthesize(
      { serviceAccount: account },
      { fetch: fetch as typeof globalThis.fetch, now: () => clock },
    );

    await synthesize("Eins", "de-DE-Chirp3-HD-Kore");
    await synthesize("Zwei", "de-DE-Chirp3-HD-Kore");
    expect(assertions).toHaveLength(1); // o token foi reaproveitado

    const [header, claims, signature] = assertions[0]!.split(".");
    const verify = createVerify("RSA-SHA256").update(`${header}.${claims}`);
    expect(verify.verify(createPublicKey(privateKey), signature!, "base64url")).toBe(true);
    expect(JSON.parse(Buffer.from(claims!, "base64url").toString())).toMatchObject({
      iss: "tts@projeto.iam.gserviceaccount.com",
      scope: "https://www.googleapis.com/auth/cloud-platform",
      aud: "https://oauth2.googleapis.com/token",
    });
    const ttsCall = fetch.mock.calls.find(([url]) => url.includes("texttospeech"));
    expect((ttsCall?.[1]?.headers as Record<string, string>).authorization).toBe("Bearer token-1");

    clock += 3600_000; // venceu: pede outro
    await synthesize("Drei", "de-DE-Chirp3-HD-Kore");
    expect(assertions).toHaveLength(2);
  });

  it("recusa credencial malformada sem mostrar o conteúdo", () => {
    expect(() => parseServiceAccount("{segredo")).toThrow(
      "GOOGLE_TTS_CREDENTIALS não é um JSON válido",
    );
    expect(() => parseServiceAccount('{"private_key":"segredo"}')).toThrow(
      /precisa ter client_email/,
    );
  });
});
