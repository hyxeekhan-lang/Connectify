import { eq } from "drizzle-orm";
import { hash } from "bcryptjs";
import { z } from "zod";
import { createSession } from "@/lib/auth/session";
import { isRegistrationRateLimited } from "@/lib/auth/rate-limit";
import {
  PhoneOtpNotConfiguredError,
  PhoneOtpProviderError,
  isPhoneOtpConfigured,
  verifyPhoneOtp
} from "@/lib/auth/phone-otp";
import { getDatabase } from "@/lib/db";
import { userProfiles, userSettings, users } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, isUniqueConstraintError, jsonError, requestAddress } from "@/lib/http";
import { isPhoneCountryCode, normalizePhoneNumber } from "@/lib/phone";

export const runtime = "nodejs";

const registrationSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  username: z.string().trim().regex(/^[a-zA-Z0-9_]{3,32}$/),
  email: z.string().trim().email().max(320),
  phoneNumber: z.string().trim().min(1).max(64),
  phoneCountryCode: z.string().trim().length(2).refine(isPhoneCountryCode),
  phoneOtpCode: z.string().trim().regex(/^\d{4,10}$/).optional(),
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

    const phone = normalizePhoneNumber(payload.data.phoneNumber, payload.data.phoneCountryCode);
    if (!phone) return jsonError("Enter a valid phone number.", 400);
    if (payload.data.phoneOtpCode && !isPhoneOtpConfigured()) {
      return jsonError("SMS verification is not configured. The phone number will remain unverified.", 503);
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

    let phoneVerifiedAt: Date | null = null;
    if (payload.data.phoneOtpCode) {
      if (!(await verifyPhoneOtp(phone.e164, payload.data.phoneOtpCode))) {
        return jsonError("That phone verification code is invalid or expired.", 400);
      }
      phoneVerifiedAt = new Date();
    }

    const passwordHash = await hash(payload.data.password, 12);
    const user = await db.transaction(async (tx) => {
      const [createdUser] = await tx
        .insert(users)
        .values({
          email,
          username,
          passwordHash,
          fullName: payload.data.fullName,
          phoneNumber: phone.e164,
          phoneE164: phone.e164,
          phoneCountryCode: phone.countryCode,
          phoneVerifiedAt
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
      return jsonError("Email, username, or phone number is already in use.", 409);
    }
    if (error instanceof PhoneOtpNotConfiguredError) return jsonError(error.message, 503);
    if (error instanceof PhoneOtpProviderError) {
      console.error("Phone OTP provider could not verify a registration code.");
      return jsonError("Phone verification is temporarily unavailable.", 502);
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
