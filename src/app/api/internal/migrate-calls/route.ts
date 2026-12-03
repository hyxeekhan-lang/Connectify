import { Pool } from "@neondatabase/serverless";
import { timingSafeEqual } from "node:crypto";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  const authorization = request.headers.get("authorization");
  const expected = process.env.MIGRATION_TOKEN;
  if (!expected || !authorization?.startsWith("Bearer ")) {
    return Response.json({ error: "Not authorized." }, { status: 403 });
  }
  const supplied = authorization.slice("Bearer ".length);
  const suppliedBytes = Buffer.from(supplied);
  const expectedBytes = Buffer.from(expected);
  if (
    suppliedBytes.length !== expectedBytes.length ||
    !timingSafeEqual(suppliedBytes, expectedBytes)
  ) {
    return Response.json({ error: "Not authorized." }, { status: 403 });
  }
  if (!process.env.DATABASE_URL) {
    return Response.json({ error: "DATABASE_URL is not configured." }, { status: 503 });
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await pool.query(`
      ALTER TABLE "connectify"."user_settings"
      ADD COLUMN IF NOT EXISTS "allow_incoming_calls" boolean DEFAULT true NOT NULL
    `);
    const verification = await pool.query(`
      SELECT column_name, data_type, column_default, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'connectify'
        AND table_name = 'user_settings'
        AND column_name = 'allow_incoming_calls'
    `);
    return Response.json({ status: "ok", columns: verification.rows });
  } finally {
    await pool.end();
  }
}
