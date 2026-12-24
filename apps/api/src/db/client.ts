import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import pg from "pg";
import * as schema from "./schema.ts";

/** Independe do driver: o `pg` em produção e o PGlite nos testes. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/** Driver padrão do Postgres: o mesmo código serve para o banco local e para o Neon. */
export function createDb(url: string) {
  const pool = new pg.Pool({ connectionString: url, max: 5 });
  const db: Db = drizzle(pool, { schema });
  return { db, pool };
}

export async function ensureUser(db: Db, id: string) {
  await db.insert(schema.users).values({ id }).onConflictDoNothing();
}
