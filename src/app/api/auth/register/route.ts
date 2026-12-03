import { eq } from "drizzle-orm";
import { hash } from "bcryptjs";
import { z } from "zod";
import { createSession } from "@/lib/auth/session";
import { isRegistrationRateLimited } from "@/lib/auth/rate-limit";
import { getDatabase } from "@/lib/db";
import { userProfiles, userSettings, users } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, isUniqueConstraintError, jsonError, requestAddress } from "@/lib/http";

export const runtime = "nodejs";

const registrationSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  username: z.string().trim().regex(/^[a-zA-Z0-9_]{3,32}$/),
  email: z.string().trim().email().max(320),
  phoneNumber: z.string().trim().max(32).optional().or(z.literal("")),
  password: z
    .string()
    .min(10)
    .max(72)
    .refine((value) => new TextEncoder().encode(value).length <= 72, "Password is too long.")
});

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const payload = registrationSchema.safeParse(await request.json());
    if (!payload.success) {
      return jsonError(payload.error.issues[0]?.message || "Check your registration details.", 400);
    }

    const db = getDatabase();
    const email = payload.data.email.toLowerCase();
    const username = payload.data.username.toLowerCase();
    if (await isRegistrationRateLimited(email, requestAddress(request))) {
      return jsonError("Too many registration attempts. Try again later.", 429);
    }
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existing.length) return jsonError("Email or username is already in use.", 409);

    const passwordHash = await hash(payload.data.password, 12);
    const user = await db.transaction(async (tx) => {
      const [createdUser] = await tx
        .insert(users)
        .values({
          email,
          username,
          passwordHash,
          fullName: payload.data.fullName,
          phoneNumber: payload.data.phoneNumber || null
        })
        .returning({
          id: users.id,
          email: users.email,
          username: users.username,
          fullName: users.fullName
        });
      await tx.insert(userProfiles).values({ userId: createdUser.id });
      await tx.insert(userSettings).values({ userId: createdUser.id });
      return createdUser;
    });
    await createSession(user.id);
    return Response.json({ user }, { status: 201 });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return jsonError("Email or username is already in use.", 409);
    }
    if (error instanceof Error && error.message.includes("same-origin")) {
      return jsonError(error.message, 403);
    }
    console.error("Registration failed:", errorMessage(error));
    return jsonError(
      error instanceof Error && (error.message.includes("DATABASE_URL") || error.message.includes("AUTH_SECRET"))
        ? error.message
        : "Registration could not be completed.",
      error instanceof Error && (error.message.includes("DATABASE_URL") || error.message.includes("AUTH_SECRET")) ? 503 : 500
    );
  }
}
