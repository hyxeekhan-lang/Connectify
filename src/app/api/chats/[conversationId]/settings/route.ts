import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getActiveMembership } from "@/lib/chat-service";
import { getDatabase } from "@/lib/db";
import { conversationSettings } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";

export const runtime = "nodejs";

const settingsPatchSchema = z.object({
  isPinned: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  isMuted: z.boolean().optional(),
  isUnread: z.boolean().optional()
}).refine((value) => Object.keys(value).length > 0, "Change at least one setting.");

export async function PATCH(
  request: Request,
  context: { params: Promise<{ conversationId: string }> }
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const { conversationId } = await context.params;
    const payload = settingsPatchSchema.safeParse(await request.json());
    if (!z.string().uuid().safeParse(conversationId).success || !payload.success) {
      return jsonError("Conversation settings are invalid.", 400);
    }
    if (!(await getActiveMembership(user.id, conversationId))) return jsonError("Conversation not found.", 404);

    await getDatabase().insert(conversationSettings)
      .values({ conversationId, userId: user.id, ...payload.data })
      .onConflictDoUpdate({
        target: [conversationSettings.conversationId, conversationSettings.userId],
        set: payload.data
      });
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    console.error("Conversation settings update failed:", errorMessage(error));
    return jsonError("Conversation settings could not be saved.", 500);
  }
}
