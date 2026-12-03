import "server-only";

import { Pool } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

let pool: Pool | undefined;
let database: NeonDatabase<typeof schema> | undefined;

export function getDatabase(): NeonDatabase<typeof schema> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured. Add the Neon connection string to the server environment.");
  }

  if (!database) {
    pool = new Pool({ connectionString, max: 5 });
    database = drizzle(pool, { schema });
  }

  return database;
}

export async function closeDatabasePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = undefined;
    database = undefined;
  }
}
