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

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    return Response.json({ error: "DATABASE_URL is not configured." }, { status: 503 });
  }

  const pool = new Pool({ connectionString });
  try {
    await pool.query(`
      ALTER TABLE "connectify"."user_profiles"
      ADD COLUMN IF NOT EXISTS "discover_by_phone" boolean DEFAULT false NOT NULL
    `);
    await pool.query(`
      ALTER TABLE "connectify"."users"
      ADD COLUMN IF NOT EXISTS "phone_e164" varchar(16)
    `);
    await pool.query(`
      ALTER TABLE "connectify"."users"
      ADD COLUMN IF NOT EXISTS "phone_country_code" varchar(2)
    `);
    await pool.query(`
      ALTER TABLE "connectify"."users"
      ADD COLUMN IF NOT EXISTS "phone_verified_at" timestamp with time zone
    `);
    await pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "users_phone_e164_unique"
      ON "connectify"."users" USING btree ("phone_e164")
    `);

    const verification = await pool.query(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'connectify'
        AND (
          (table_name = 'users' AND column_name IN ('phone_e164', 'phone_country_code', 'phone_verified_at'))
          OR (table_name = 'user_profiles' AND column_name = 'discover_by_phone')
        )
      ORDER BY table_name, column_name
    `);
    return Response.json({ status: "ok", columns: verification.rows });
  } finally {
    await pool.end();
  }
} 
