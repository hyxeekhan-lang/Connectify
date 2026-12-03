import { compare } from "bcryptjs";
import { eq, or } from "drizzle-orm";
import { z } from "zod";
import { createSession } from "@/lib/auth/session";
import { clearLoginAttempts, isLoginRateLimited } from "@/lib/auth/rate-limit";
import { getDatabase } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError, requestAddress } from "@/lib/http";

export const runtime = "nodejs";

const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(320),
  password: z.string().min(1).max(72),
  remember: z.boolean().optional()
});

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const payload = loginSchema.safeParse(await request.json());
    if (!payload.success) return jsonError("Enter your username or email and password.", 400);

    const identifier = payload.data.identifier.toLowerCase();
    if (await isLoginRateLimited(identifier, requestAddress(request))) {
      return jsonError("Too many login attempts. Try again in 15 minutes.", 429);
    }

    const [user] = await getDatabase()
      .select({
        id: users.id,
        email: users.email,
        username: users.username,
        fullName: users.fullName,
        passwordHash: users.passwordHash
      })
      .from(users)
      .where(or(eq(users.email, identifier), eq(users.username, identifier)))
      .limit(1);

    const valid = user ? await compare(payload.data.password, user.passwordHash) : false;
    if (!valid) return jsonError("Invalid username/email or password.", 401);

    await clearLoginAttempts(identifier, requestAddress(request));
    await createSession(user.id, payload.data.remember === true);
    return Response.json({
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        fullName: user.fullName
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) {
      return jsonError(error.message, 403);
    }
    console.error("Login failed:", errorMessage(error));
    return jsonError(
      error instanceof Error && (error.message.includes("DATABASE_URL") || error.message.includes("AUTH_SECRET"))
        ? error.message
        : "Login could not be completed.",
      error instanceof Error && (error.message.includes("DATABASE_URL") || error.message.includes("AUTH_SECRET"))
        ? 503
        : 500
    );
  }
}
