import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getActiveMembership } from "@/lib/chat-service";
import { getDatabase } from "@/lib/db";
import { messages, reactions } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";
import { publishRealtimeEvent } from "@/lib/realtime";

export const runtime = "nodejs";
const reactionSchema = z.object({ emoji: z.string().trim().min(1).max(32) });

export async function POST(
  request: Request,
  context: { params: Promise<{ messageId: string }> }
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const { messageId } = await context.params;
    if (!z.string().uuid().safeParse(messageId).success) return jsonError("Invalid message.", 400);
    const payload = reactionSchema.safeParse(await request.json());
    if (!payload.success) return jsonError("Reaction is invalid.", 400);

    const db = getDatabase();
    const [message] = await db.select({ conversationId: messages.conversationId }).from(messages)
      .where(eq(messages.id, messageId)).limit(1);
    if (!message || !(await getActiveMembership(user.id, message.conversationId))) {
      return jsonError("Message not found.", 404);
    }

    const match = and(
      eq(reactions.messageId, messageId),
      eq(reactions.userId, user.id),
      eq(reactions.emoji, payload.data.emoji)
    );
    const [existing] = await db.select().from(reactions).where(match).limit(1);
    if (existing) {
      await db.delete(reactions).where(match);
    } else {
      await db.insert(reactions).values({ messageId, userId: user.id, emoji: payload.data.emoji });
    }

    const currentReactions = await db.select().from(reactions)
      .where(eq(reactions.messageId, messageId));
    const realtime = await publishRealtimeEvent(message.conversationId, "reaction:update", {
      conversationId: message.conversationId,
      messageId,
      reactions: currentReactions
    });
    return Response.json({ active: !existing, realtime });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    console.error("Reaction update failed:", errorMessage(error));
    return jsonError("Reaction could not be saved.", 500);
  }
}
