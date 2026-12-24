import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { ensureUser, type Db } from "../db/client.ts";
import * as schema from "../db/schema.ts";

const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));

/** Postgres em memória com as mesmas migrations de produção. Não precisa de Docker. */
export async function createTestDb(...userIds: string[]) {
  const client = new PGlite();
  const pglite = drizzle(client, { schema });
  await migrate(pglite, { migrationsFolder });
  const db: Db = pglite;
  for (const id of userIds) await ensureUser(db, id);
  return { db, close: () => client.close() };
}
