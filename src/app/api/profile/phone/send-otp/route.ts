import { eq } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth/session";
import { isPhoneOtpRateLimited } from "@/lib/auth/rate-limit";
import {
  PhoneOtpNotConfiguredError,
  PhoneOtpProviderError,
  isPhoneOtpConfigured,
  sendPhoneOtp
} from "@/lib/auth/phone-otp";
import { getDatabase } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError, requestAddress } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    if (!isPhoneOtpConfigured()) {
      return jsonError("SMS verification is not configured. Your number cannot be discovered by phone yet.", 503);
    }

    const [record] = await getDatabase()
      .select({ phoneE164: users.phoneE164, phoneVerifiedAt: users.phoneVerifiedAt })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    if (!record?.phoneE164) return jsonError("Add a valid phone number to your profile first.", 400);
    if (record.phoneVerifiedAt) return jsonError("Your phone number is already verified.", 409);

    if (await isPhoneOtpRateLimited(record.phoneE164, requestAddress(request))) {
      return jsonError("Too many verification requests. Try again later.", 429);
    }
    await sendPhoneOtp(record.phoneE164);
    return Response.json({ sent: true });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) {
      return jsonError(error.message, 403);
    }
    if (error instanceof PhoneOtpNotConfiguredError) return jsonError(error.message, 503);
    if (error instanceof PhoneOtpProviderError) {
      console.error("Phone OTP provider rejected a verification request.");
      return jsonError("A verification code could not be sent. Please try again later.", 502);
    }
    console.error("Phone OTP request failed:", errorMessage(error));
    return jsonError("Phone verification could not be started.", 500);
  }
}
