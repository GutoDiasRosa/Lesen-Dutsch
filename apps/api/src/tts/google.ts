import type { TtsVoiceId } from "@lesen/shared";
import { createSign } from "node:crypto";
import { z } from "zod";

/** Gera o MP3 de um trecho em alemão. */
export interface Synthesize {
  (text: string, voice: TtsVoiceId): Promise<Buffer>;
}

/** O Google não respondeu ou recusou o pedido. O app cai para a voz do aparelho. */
export class TtsUnavailableError extends Error {
  override name = "TtsUnavailableError";
}

const ENDPOINT = "https://texttospeech.googleapis.com/v1/text:synthesize";
const SCOPE = "https://www.googleapis.com/auth/cloud-platform";
const TIMEOUT_MS = 20_000;

const serviceAccountSchema = z.object({
  client_email: z.string().min(1),
  private_key: z.string().min(1),
  token_uri: z.url().default("https://oauth2.googleapis.com/token"),
});
type ServiceAccount = z.infer<typeof serviceAccountSchema>;

/** Lê o JSON da conta de serviço sem nunca repetir o conteúdo na mensagem de erro. */
export function parseServiceAccount(json: string): ServiceAccount {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("GOOGLE_TTS_CREDENTIALS não é um JSON válido");
  }
  const result = serviceAccountSchema.safeParse(data);
  if (!result.success) {
    throw new Error("GOOGLE_TTS_CREDENTIALS precisa ter client_email e private_key");
  }
  return result.data;
}

const base64url = (data: string | Buffer) => Buffer.from(data).toString("base64url");

type Fetch = typeof fetch;

/** Troca a conta de serviço por um token de acesso, guardado até perto de vencer. */
function serviceAccountToken(account: ServiceAccount, fetchFn: Fetch, now: () => number) {
  let cached: { token: string; expiresAt: number } | null = null;
  return async () => {
    if (cached && cached.expiresAt - 60_000 > now()) return cached.token;
    const iat = Math.floor(now() / 1000);
    const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claims = base64url(
      JSON.stringify({
        iss: account.client_email,
        scope: SCOPE,
        aud: account.token_uri,
        iat,
        exp: iat + 3600,
      }),
    );
    const signature = createSign("RSA-SHA256")
      .update(`${header}.${claims}`)
      .sign(account.private_key, "base64url");
    const res = await fetchFn(account.token_uri, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: `${header}.${claims}.${signature}`,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok)
      throw new TtsUnavailableError(`o Google recusou a conta de serviço (${res.status})`);
    const body = z
      .object({ access_token: z.string(), expires_in: z.number() })
      .parse(await res.json());
    cached = { token: body.access_token, expiresAt: now() + body.expires_in * 1000 };
    return cached.token;
  };
}

export type GoogleAuth = { apiKey: string } | { serviceAccount: ServiceAccount };

interface Options {
  fetch?: Fetch;
  now?: () => number;
}

/** Google Cloud Text-to-Speech pela API REST, com chave de API ou conta de serviço. */
export function googleSynthesize(auth: GoogleAuth, options: Options = {}): Synthesize {
  const fetchFn = options.fetch ?? fetch;
  const token =
    "serviceAccount" in auth
      ? serviceAccountToken(auth.serviceAccount, fetchFn, options.now ?? Date.now)
      : null;

  const call = async (text: string, voice: TtsVoiceId) => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (token) headers.authorization = `Bearer ${await token()}`;
    else if ("apiKey" in auth) headers["x-goog-api-key"] = auth.apiKey;
    return fetchFn(ENDPOINT, {
      method: "POST",
      headers,
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: "de-DE", name: voice },
        // A velocidade fica no aparelho (playbackRate): o mesmo áudio serve para tudo.
        audioConfig: { audioEncoding: "MP3" },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  };

  return async (text, voice) => {
    let res: Response;
    try {
      res = await call(text, voice);
      // Uma nova tentativa para falha passageira do lado do Google.
      if (res.status === 429 || res.status >= 500) res = await call(text, voice);
    } catch (err) {
      if (err instanceof TtsUnavailableError) throw err;
      throw new TtsUnavailableError("não consegui falar com o Google", { cause: err });
    }
    if (!res.ok) {
      // O corpo traz o motivo (chave inválida, API desligada), útil no log; nunca traz a chave.
      const detail = (await res.text().catch(() => "")).slice(0, 300);
      throw new TtsUnavailableError(`o Google respondeu ${res.status}: ${detail}`);
    }
    const body = z.object({ audioContent: z.string().min(1) }).safeParse(await res.json());
    if (!body.success) throw new TtsUnavailableError("o Google não devolveu áudio");
    return Buffer.from(body.data.audioContent, "base64");
  };
}
