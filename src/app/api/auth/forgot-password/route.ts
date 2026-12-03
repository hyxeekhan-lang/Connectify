import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { createTransport } from "nodemailer";
import { z } from "zod";
import { isResetRateLimited } from "@/lib/auth/rate-limit";
import { getDatabase } from "@/lib/db";
import { passwordResetTokens, users } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError, requestAddress } from "@/lib/http";

export const runtime = "nodejs";

const requestSchema = z.object({ email: z.string().trim().email().max(320) });
const GENERIC_RESPONSE = "If the account exists, password reset instructions will be sent.";

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const payload = requestSchema.safeParse(await request.json());
    if (!payload.success) return jsonError("Enter a valid email address.", 400);
    if (!process.env.SMTP_URL || !process.env.MAIL_FROM || !process.env.APP_ORIGIN) {
      return jsonError("Password reset email is not configured on this server.", 503);
    }

    const email = payload.data.email.toLowerCase();
    if (await isResetRateLimited(email, requestAddress(request))) {
      return jsonError("Too many reset requests. Try again later.", 429);
    }

    const [user] = await getDatabase()
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (!user) return Response.json({ message: GENERIC_RESPONSE });

    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await getDatabase().insert(passwordResetTokens).values({ tokenHash, userId: user.id, expiresAt });

    const resetUrl = new URL("/reset-password", process.env.APP_ORIGIN);
    resetUrl.searchParams.set("token", token);
    try {
      const transport = createTransport(process.env.SMTP_URL);
      await transport.sendMail({
        from: process.env.MAIL_FROM,
        to: user.email,
        subject: "Reset your Connectify password",
        text: `Use this one-time link within 30 minutes: ${resetUrl.toString()}`,
        html: `<p>Use this one-time link within 30 minutes:</p><p><a href="${resetUrl.toString()}">Reset password</a></p>`
      });
    } catch (error) {
      await getDatabase().delete(passwordResetTokens).where(eq(passwordResetTokens.tokenHash, tokenHash));
      console.error("Password reset email delivery failed:", errorMessage(error));
      return jsonError("Password reset email could not be sent. Please try again later.", 503);
    }

    return Response.json({ message: GENERIC_RESPONSE });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) {
      return jsonError(error.message, 403);
    }
    console.error("Password reset request failed:", errorMessage(error));
    return jsonError(
      error instanceof Error && (error.message.includes("DATABASE_URL") || error.message.includes("AUTH_SECRET"))
        ? error.message
        : "Password reset could not be requested.",
      error instanceof Error && (error.message.includes("DATABASE_URL") || error.message.includes("AUTH_SECRET")) ? 503 : 500
    );
  }
}
