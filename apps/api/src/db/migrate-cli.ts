import { loadEnv } from "../env.ts";
import { runMigrations } from "./migrate.ts";

await runMigrations(loadEnv().migrationUrl);
console.log("Migrations aplicadas.");
