import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

// Relativo ao pacote: funciona tanto em src/db (tsx) quanto em dist (bundle).
const migrationsFolder = fileURLToPath(
  new URL(import.meta.url.includes("/dist/") ? "../drizzle" : "../../drizzle", import.meta.url),
);

export async function runMigrations(url: string) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    await client.end();
  }
}
