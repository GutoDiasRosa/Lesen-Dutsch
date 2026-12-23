import { buildApp } from "./app.ts";
import { fixedTokenAuth, OWNER_ID } from "./auth.ts";
import { createDb, ensureUser } from "./db/client.ts";
import { runMigrations } from "./db/migrate.ts";
import { loadEnv } from "./env.ts";

const env = loadEnv();

// Antes de abrir a porta: se a migration falhar, a versão nova não entra no ar.
await runMigrations(env.migrationUrl);
const { db, pool } = createDb(env.databaseUrl);
await ensureUser(db, OWNER_ID);

const app = await buildApp({
  authenticate: fixedTokenAuth(env.appToken),
  webOrigins: env.webOrigins,
  logger: true,
});
pool.on("error", (err) => app.log.error(err, "conexão ociosa com o banco caiu"));
app.addHook("onClose", () => pool.end());

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}

await app.listen({ port: env.port, host: "0.0.0.0" });
