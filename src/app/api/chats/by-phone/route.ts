import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { ChatNotAllowedError, startDirectConversation } from "@/lib/chat-service";
import { isPhoneChatStartRateLimited } from "@/lib/auth/rate-limit";
import { findPhoneDiscoveryMatch } from "@/lib/phone-discovery";
import { isPhoneCountryCode, normalizePhoneNumber } from "@/lib/phone";
import { assertSameOrigin, errorMessage, jsonError, requestAddress } from "@/lib/http";

export const runtime = "nodejs";

const startChatSchema = z.object({
  phoneNumber: z.string().trim().min(1).max(64),
  countryCode: z.string().trim().length(2).refine(isPhoneCountryCode)
});

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);

    const body = await request.json().catch(() => null);
    const payload = startChatSchema.safeParse(body);
    if (!payload.success) return jsonError("Enter a valid phone number and country.", 400);
    const phone = normalizePhoneNumber(payload.data.phoneNumber, payload.data.countryCode);
    if (!phone) return jsonError("Enter a valid phone number.", 400);

    if (await isPhoneChatStartRateLimited(user.id, phone.e164, requestAddress(request))) {
      return jsonError("Too many chat requests. Try again later.", 429);
    }
    const target = await findPhoneDiscoveryMatch(user.id, phone.e164);
    if (!target) return jsonError("This account is not available for phone discovery.", 404);

    const result = await startDirectConversation(user.id, target.id);
    return Response.json(result, { status: result.created ? 201 : 200 });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) {
      return jsonError(error.message, 403);
    }
    if (error instanceof ChatNotAllowedError) {
      return jsonError("This conversation cannot be started.", 403);
    }
    console.error("Phone conversation start failed:", errorMessage(error));
    return jsonError("The conversation could not be started.", 500);
  }
}
