import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getActiveMembership } from "@/lib/chat-service";
import { getDatabase } from "@/lib/db";
import { messages, starredMessages } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";

export const runtime = "nodejs";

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

    const db = getDatabase();
    const [message] = await db.select({ conversationId: messages.conversationId }).from(messages)
      .where(eq(messages.id, messageId)).limit(1);
    if (!message || !(await getActiveMembership(user.id, message.conversationId))) {
      return jsonError("Message not found.", 404);
    }

    const condition = and(eq(starredMessages.messageId, messageId), eq(starredMessages.userId, user.id));
    const [existing] = await db.select().from(starredMessages).where(condition).limit(1);
    if (existing) {
      await db.delete(starredMessages).where(condition);
      return Response.json({ starred: false });
    }
    await db.insert(starredMessages).values({ messageId, userId: user.id });
    return Response.json({ starred: true });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    console.error("Message star update failed:", errorMessage(error));
    return jsonError("Starred message could not be updated.", 500);
  }
}
