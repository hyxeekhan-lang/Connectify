import { and, eq, or } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDirectConversationId, listUserChats } from "@/lib/chat-service";
import { getDatabase } from "@/lib/db";
import { blockedUsers, conversationMembers, conversationSettings, conversations, users } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";

export const runtime = "nodejs";

const startChatSchema = z.object({ userId: z.string().uuid() });

export async function GET(): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    return Response.json({ chats: await listUserChats(user.id) });
  } catch (error) {
    console.error("Chat list failed:", errorMessage(error));
    return jsonError(
      error instanceof Error && error.message.includes("DATABASE_URL")
        ? error.message
        : "Chats could not be loaded.",
      error instanceof Error && error.message.includes("DATABASE_URL") ? 503 : 500
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const payload = startChatSchema.safeParse(await request.json());
    if (!payload.success) return jsonError("A valid user ID is required.", 400);
    if (payload.data.userId === user.id) return jsonError("You cannot start a conversation with yourself.", 400);

    const db = getDatabase();
    const [target] = await db.select({ id: users.id }).from(users).where(eq(users.id, payload.data.userId)).limit(1);
    if (!target) return jsonError("User not found.", 404);

    const [block] = await db
      .select({ blockerId: blockedUsers.blockerId })
      .from(blockedUsers)
      .where(or(
        and(eq(blockedUsers.blockerId, user.id), eq(blockedUsers.blockedId, target.id)),
        and(eq(blockedUsers.blockerId, target.id), eq(blockedUsers.blockedId, user.id))
      ))
      .limit(1);
    if (block) return jsonError("This conversation cannot be started.", 403);

    const conversationId = getDirectConversationId(user.id, target.id);
    await db.transaction(async (tx) => {
      await tx
        .insert(conversations)
        .values({ id: conversationId, type: "direct", createdBy: user.id })
        .onConflictDoNothing();
      await tx
        .insert(conversationMembers)
        .values([
          { conversationId, userId: user.id, role: "member" },
          { conversationId, userId: target.id, role: "member" }
        ])
        .onConflictDoNothing();
      await tx
        .insert(conversationSettings)
        .values([
          { conversationId, userId: user.id },
          { conversationId, userId: target.id }
        ])
        .onConflictDoNothing();
    });

    const chat = (await listUserChats(user.id)).find((item) => item.id === conversationId);
    if (!chat) return jsonError("Conversation could not be created.", 500);
    return Response.json({ chat }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    console.error("Conversation creation failed:", errorMessage(error));
    return jsonError(
      error instanceof Error && error.message.includes("DATABASE_URL")
        ? error.message
        : "Conversation could not be created.",
      error instanceof Error && error.message.includes("DATABASE_URL") ? 503 : 500
    );
  }
}
