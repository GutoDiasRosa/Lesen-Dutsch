import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema.ts";

export type Db = NodePgDatabase<typeof schema>;

/** Driver padrão do Postgres: o mesmo código serve para o banco local e para o Neon. */
export function createDb(url: string) {
  const pool = new pg.Pool({ connectionString: url, max: 5 });
  return { db: drizzle(pool, { schema }) as Db, pool };
}

export async function ensureUser(db: Db, id: string) {
  await db.insert(schema.users).values({ id }).onConflictDoNothing();
}
