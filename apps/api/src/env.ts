import { z } from "zod";
import { DEFAULT_MODEL } from "./ai/complete.ts";
import { DEFAULT_AI_LIMITS } from "./routes/ai.ts";
import { DEFAULT_TTS_CHARS_PER_HOUR } from "./routes/tts.ts";
import { parseServiceAccount, type GoogleAuth } from "./tts/google.ts";

const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optionalUrl = z.preprocess(emptyToUndefined, z.url().optional());
// O padrão fica dentro do preprocess para valer também quando o .env traz a variável vazia.
const optionalString = z.preprocess(emptyToUndefined, z.string().trim().optional());
const stringOr = (fallback: string) =>
  z.preprocess(emptyToUndefined, z.string().trim().default(fallback));
const positiveIntOr = (fallback: number) =>
  z.preprocess(emptyToUndefined, z.coerce.number().int().positive().default(fallback));

const envSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(3001),
    APP_TOKEN: z.string().min(24, "use pelo menos 24 caracteres"),
    WEB_ORIGINS: z
      .string()
      .default("http://localhost:5173")
      .transform((s) =>
        s
          .split(",")
          .map((o) => o.trim().replace(/\/+$/, ""))
          .filter(Boolean),
      ),
    DATABASE_URL: z.url(),
    DATABASE_URL_DIRECT: optionalUrl,
    ANTHROPIC_API_KEY: optionalString,
    ANTHROPIC_MODEL: stringOr(DEFAULT_MODEL),
    AI_TEXTS_PER_HOUR: positiveIntOr(DEFAULT_AI_LIMITS.textsPerHour),
    AI_QUESTIONS_PER_HOUR: positiveIntOr(DEFAULT_AI_LIMITS.questionsPerHour),
    GOOGLE_TTS_API_KEY: optionalString,
    GOOGLE_TTS_CREDENTIALS: optionalString,
    TTS_CHARS_PER_HOUR: positiveIntOr(DEFAULT_TTS_CHARS_PER_HOUR),
  })
  .transform((e) => ({
    port: e.PORT,
    appToken: e.APP_TOKEN,
    webOrigins: e.WEB_ORIGINS,
    databaseUrl: e.DATABASE_URL,
    migrationUrl: e.DATABASE_URL_DIRECT ?? e.DATABASE_URL,
    anthropicApiKey: e.ANTHROPIC_API_KEY,
    anthropicModel: e.ANTHROPIC_MODEL,
    aiLimits: { textsPerHour: e.AI_TEXTS_PER_HOUR, questionsPerHour: e.AI_QUESTIONS_PER_HOUR },
    googleTts: googleAuth(e.GOOGLE_TTS_API_KEY, e.GOOGLE_TTS_CREDENTIALS),
    ttsCharsPerHour: e.TTS_CHARS_PER_HOUR,
  }));

/** A conta de serviço vence a chave de API quando as duas estão preenchidas. */
function googleAuth(
  apiKey: string | undefined,
  credentials: string | undefined,
): GoogleAuth | null {
  if (credentials) return { serviceAccount: parseServiceAccount(credentials) };
  if (apiKey) return { apiKey };
  return null;
}

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    // Mostra só o nome da variável e o motivo, nunca o valor.
    throw new Error(`Variáveis de ambiente inválidas:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
