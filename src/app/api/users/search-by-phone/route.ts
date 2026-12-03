import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { isPhoneSearchRateLimited } from "@/lib/auth/rate-limit";
import { findPhoneDiscoveryMatch } from "@/lib/phone-discovery";
import { isPhoneCountryCode, normalizePhoneNumber } from "@/lib/phone";
import { assertSameOrigin, errorMessage, jsonError, requestAddress } from "@/lib/http";

export const runtime = "nodejs";

const searchSchema = z.object({
  phoneNumber: z.string().trim().min(1).max(64),
  countryCode: z.string().trim().length(2).refine(isPhoneCountryCode)
});

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);

    const body = await request.json().catch(() => null);
    const payload = searchSchema.safeParse(body);
    if (!payload.success) return jsonError("Enter a valid phone number and country.", 400);
    const phone = normalizePhoneNumber(payload.data.phoneNumber, payload.data.countryCode);
    if (!phone) return jsonError("Enter a valid phone number.", 400);

    if (await isPhoneSearchRateLimited(user.id, phone.e164, requestAddress(request))) {
      return jsonError("Too many phone searches. Try again later.", 429);
    }

    const match = await findPhoneDiscoveryMatch(user.id, phone.e164);
    return Response.json({ user: match });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) {
      return jsonError(error.message, 403);
    }
    console.error("Phone number search failed:", errorMessage(error));
    return jsonError("The phone number could not be searched.", 500);
  }
}
