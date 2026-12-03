import { createHash } from "node:crypto";
import { hash } from "bcryptjs";
import { and, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDatabase } from "@/lib/db";
import { passwordResetTokens, userSessions, users } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";

export const runtime = "nodejs";

const resetSchema = z.object({
  token: z.string().min(20).max(128),
  password: z
    .string()
    .min(10)
    .max(72)
    .refine((value) => new TextEncoder().encode(value).length <= 72, "Password is too long.")
});

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const payload = resetSchema.safeParse(await request.json());
    if (!payload.success) return jsonError(payload.error.issues[0]?.message || "Reset details are invalid.", 400);

    const tokenHash = createHash("sha256").update(payload.data.token).digest("hex");
    const db = getDatabase();
    const [record] = await db
      .select({ userId: passwordResetTokens.userId })
      .from(passwordResetTokens)
      .where(and(
        eq(passwordResetTokens.tokenHash, tokenHash),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, new Date())
      ))
      .limit(1);
    if (!record) return jsonError("This reset link is invalid or has expired.", 400);

    const passwordHash = await hash(payload.data.password, 12);
    await db.transaction(async (tx) => {
      const [validToken] = await tx
        .select({ tokenHash: passwordResetTokens.tokenHash })
        .from(passwordResetTokens)
        .where(and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, new Date())
        ))
        .for("update")
        .limit(1);
      if (!validToken) throw new Error("RESET_TOKEN_USED");
      await tx.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, record.userId));
      await tx.delete(userSessions).where(eq(userSessions.userId, record.userId));
      await tx.update(passwordResetTokens).set({ usedAt: new Date() }).where(eq(passwordResetTokens.tokenHash, tokenHash));
    });

    return Response.json({ message: "Password changed. You can now sign in." });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) {
      return jsonError(error.message, 403);
    }
    if (error instanceof Error && error.message === "RESET_TOKEN_USED") {
      return jsonError("This reset link is invalid or has expired.", 400);
    }
    console.error("Password reset failed:", errorMessage(error));
    return jsonError(
      error instanceof Error && error.message.includes("DATABASE_URL")
        ? error.message
        : "Password could not be reset.",
      error instanceof Error && error.message.includes("DATABASE_URL") ? 503 : 500
    );
  }
}
