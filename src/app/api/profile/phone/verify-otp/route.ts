import { eq } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { isPhoneOtpVerificationRateLimited } from "@/lib/auth/rate-limit";
import {
  PhoneOtpNotConfiguredError,
  PhoneOtpProviderError,
  isPhoneOtpConfigured,
  verifyPhoneOtp
} from "@/lib/auth/phone-otp";
import { getDatabase } from "@/lib/db";
import { userProfiles, users } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError, requestAddress } from "@/lib/http";

export const runtime = "nodejs";

const verificationSchema = z.object({
  code: z.string().trim().regex(/^\d{4,10}$/)
});

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    if (!isPhoneOtpConfigured()) {
      return jsonError("SMS verification is not configured. Phone discovery remains disabled.", 503);
    }

    const body = await request.json().catch(() => null);
    const payload = verificationSchema.safeParse(body);
    if (!payload.success) return jsonError("Enter the verification code you received.", 400);

    const db = getDatabase();
    const [record] = await db
      .select({ phoneE164: users.phoneE164, phoneVerifiedAt: users.phoneVerifiedAt })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    if (!record?.phoneE164) return jsonError("Add a valid phone number to your profile first.", 400);
    if (record.phoneVerifiedAt) return jsonError("Your phone number is already verified.", 409);

    if (await isPhoneOtpVerificationRateLimited(
      record.phoneE164,
      user.id,
      requestAddress(request)
    )) {
      return jsonError("Too many verification attempts. Try again later.", 429);
    }

    if (!(await verifyPhoneOtp(record.phoneE164, payload.data.code))) {
      return jsonError("That verification code is invalid or expired.", 400);
    }

    const verifiedAt = new Date();
    await db.transaction(async (tx) => {
      await tx.update(users).set({ phoneVerifiedAt: verifiedAt }).where(eq(users.id, user.id));
      await tx.update(userProfiles).set({ updatedAt: verifiedAt }).where(eq(userProfiles.userId, user.id));
    });
    return Response.json({ verified: true, phoneVerifiedAt: verifiedAt });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) {
      return jsonError(error.message, 403);
    }
    if (error instanceof PhoneOtpNotConfiguredError) return jsonError(error.message, 503);
    if (error instanceof PhoneOtpProviderError) {
      console.error("Phone OTP provider could not verify a code.");
      return jsonError("Phone verification is temporarily unavailable.", 502);
    }
    console.error("Phone OTP verification failed:", errorMessage(error));
    return jsonError("Phone verification could not be completed.", 500);
  }
}
