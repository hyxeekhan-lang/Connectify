import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getActiveMembership } from "@/lib/chat-service";
import { getDatabase } from "@/lib/db";
import { conversationMembers, hiddenMessages, messages } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";
import { publishRealtimeEvent } from "@/lib/realtime";

export const runtime = "nodejs";
const editSchema = z.object({ body: z.string().trim().min(1).max(4000) });

export async function PATCH(
  request: Request,
  context: { params: Promise<{ messageId: string }> }
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const { messageId } = await context.params;
    if (!z.string().uuid().safeParse(messageId).success) return jsonError("Invalid message.", 400);
    const payload = editSchema.safeParse(await request.json());
    if (!payload.success) return jsonError("Message text must be between 1 and 4000 characters.", 400);

    const db = getDatabase();
    const [message] = await db.select().from(messages).where(eq(messages.id, messageId)).limit(1);
    if (!message || !(await getActiveMembership(user.id, message.conversationId))) {
      return jsonError("Message not found.", 404);
    }
    if (message.senderId !== user.id) return jsonError("Only the sender can edit this message.", 403);
    if (Date.now() - message.createdAt.getTime() > 15 * 60 * 1000) {
      return jsonError("Messages can only be edited within 15 minutes.", 409);
    }
    const [updated] = await db
      .update(messages)
      .set({ body: payload.data.body, editedAt: new Date() })
      .where(and(eq(messages.id, messageId), eq(messages.senderId, user.id), isNull(messages.deletedAt)))
      .returning();
    if (!updated) return jsonError("Message not found.", 404);
    const realtime = await publishRealtimeEvent(updated.conversationId, "message:edited", updated);
    return Response.json({ message: updated, realtime });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    console.error("Message edit failed:", errorMessage(error));
    return jsonError("Message could not be edited.", 500);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ messageId: string }> }
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const { messageId } = await context.params;
    if (!z.string().uuid().safeParse(messageId).success) return jsonError("Invalid message.", 400);

    const url = new URL(request.url);
    const forEveryone = url.searchParams.get("forEveryone") === "true";
    const db = getDatabase();
    const [message] = await db.select().from(messages).where(eq(messages.id, messageId)).limit(1);
    if (!message || !(await getActiveMembership(user.id, message.conversationId))) {
      return jsonError("Message not found.", 404);
    }

    if (forEveryone) {
      const [membership] = await db
        .select({ role: conversationMembers.role })
        .from(conversationMembers)
        .where(and(
          eq(conversationMembers.conversationId, message.conversationId),
          eq(conversationMembers.userId, user.id),
          isNull(conversationMembers.leftAt)
        ))
        .limit(1);
      const mayDelete = message.senderId === user.id ||
        (membership?.role === "admin" && Date.now() - message.createdAt.getTime() <= 60 * 60 * 1000);
      if (!mayDelete) return jsonError("You are not allowed to delete this message for everyone.", 403);
      const [updated] = await db
        .update(messages)
        .set({ body: null, deletedAt: new Date(), deletedForEveryone: true })
        .where(eq(messages.id, messageId))
        .returning();
      if (!updated) return jsonError("Message not found.", 404);
      const realtime = await publishRealtimeEvent(message.conversationId, "message:deleted", {
        id: updated.id,
        conversationId: updated.conversationId
      });
      return Response.json({ success: true, scope: "everyone", realtime });
    }

    await db.insert(hiddenMessages)
      .values({ messageId, userId: user.id })
      .onConflictDoNothing();
    return Response.json({ success: true, scope: "me" });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    console.error("Message deletion failed:", errorMessage(error));
    return jsonError("Message could not be deleted.", 500);
  }
}
