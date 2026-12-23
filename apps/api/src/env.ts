import { z } from "zod";

const optionalUrl = z.preprocess((v) => (v === "" ? undefined : v), z.url().optional());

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
  })
  .transform((e) => ({
    port: e.PORT,
    appToken: e.APP_TOKEN,
    webOrigins: e.WEB_ORIGINS,
    databaseUrl: e.DATABASE_URL,
    migrationUrl: e.DATABASE_URL_DIRECT ?? e.DATABASE_URL,
  }));

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    // Mostra só o nome da variável e o motivo, nunca o valor.
    throw new Error(`Variáveis de ambiente inválidas:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
