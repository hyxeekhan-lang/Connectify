import { z } from "zod";
import { isPhoneOtpRateLimited } from "@/lib/auth/rate-limit";
import {
  PhoneOtpNotConfiguredError,
  PhoneOtpProviderError,
  isPhoneOtpConfigured,
  sendPhoneOtp
} from "@/lib/auth/phone-otp";
import { isPhoneCountryCode, normalizePhoneNumber } from "@/lib/phone";
import { assertSameOrigin, errorMessage, jsonError, requestAddress } from "@/lib/http";

export const runtime = "nodejs";

const requestSchema = z.object({
  phoneNumber: z.string().trim().min(1).max(64),
  countryCode: z.string().trim().length(2).refine(isPhoneCountryCode)
});

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const body = await request.json().catch(() => null);
    const payload = requestSchema.safeParse(body);
    if (!payload.success) return jsonError("Enter a valid phone number and country.", 400);

    const phone = normalizePhoneNumber(payload.data.phoneNumber, payload.data.countryCode);
    if (!phone) return jsonError("Enter a valid phone number.", 400);
    if (!isPhoneOtpConfigured()) {
      return jsonError("SMS verification is not configured. Phone discovery will remain unavailable.", 503);
    }
    if (await isPhoneOtpRateLimited(phone.e164, requestAddress(request))) {
      return jsonError("Too many verification requests. Try again later.", 429);
    }

    await sendPhoneOtp(phone.e164);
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
