import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getActiveMembership, persistMessage } from "@/lib/chat-service";
import { getDatabase } from "@/lib/db";
import { messages } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";
import { publishRealtimeEvent } from "@/lib/realtime";

export const runtime = "nodejs";
const forwardSchema = z.object({ conversationId: z.string().uuid() });

export async function POST(
  request: Request,
  context: { params: Promise<{ messageId: string }> }
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const { messageId } = await context.params;
    const payload = forwardSchema.safeParse(await request.json());
    if (!z.string().uuid().safeParse(messageId).success || !payload.success) {
      return jsonError("Forward request is invalid.", 400);
    }

    const db = getDatabase();
    const [source] = await db.select().from(messages).where(eq(messages.id, messageId)).limit(1);
    if (!source || !(await getActiveMembership(user.id, source.conversationId))) {
      return jsonError("Message not found.", 404);
    }
    if (source.deletedForEveryone || !source.body) return jsonError("This message cannot be forwarded.", 409);

    const forwarded = await persistMessage({
      userId: user.id,
      conversationId: payload.data.conversationId,
      clientId: randomUUID(),
      body: source.body,
      forwardedFromId: source.id
    });
    const realtime = await publishRealtimeEvent(
      payload.data.conversationId,
      "message:new",
      forwarded
    );
    return Response.json({ message: forwarded, realtime }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    if (error instanceof Error && error.message === "CONVERSATION_ACCESS_DENIED") return jsonError("Conversation not found.", 404);
    console.error("Message forward failed:", errorMessage(error));
    return jsonError("Message could not be forwarded.", 500);
  }
}
