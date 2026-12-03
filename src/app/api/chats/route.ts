import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import {
  ChatNotAllowedError,
  ChatTargetNotFoundError,
  listUserChats,
  startDirectConversation
} from "@/lib/chat-service";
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

    const { chat } = await startDirectConversation(user.id, payload.data.userId);
    return Response.json({ chat }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    if (error instanceof ChatTargetNotFoundError) return jsonError(error.message, 404);
    if (error instanceof ChatNotAllowedError) return jsonError(error.message, 403);
    console.error("Conversation creation failed:", errorMessage(error));
    return jsonError(
      error instanceof Error && error.message.includes("DATABASE_URL")
        ? error.message
        : "Conversation could not be created.",
      error instanceof Error && error.message.includes("DATABASE_URL") ? 503 : 500
    );
  }
}
