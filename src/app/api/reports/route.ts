import { eq } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getActiveMembership } from "@/lib/chat-service";
import { getDatabase } from "@/lib/db";
import { messages, reports, users } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";

export const runtime = "nodejs";
const reportSchema = z.object({
  reportedUserId: z.string().uuid().optional(),
  messageId: z.string().uuid().optional(),
  reason: z.enum(["spam", "harassment", "impersonation", "inappropriate", "other"]),
  details: z.string().trim().max(1000).optional()
}).refine((value) => value.reportedUserId || value.messageId, "Choose a user or message to report.");

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const payload = reportSchema.safeParse(await request.json());
    if (!payload.success) return jsonError(payload.error.issues[0]?.message || "Report details are invalid.", 400);
    if (payload.data.reportedUserId === user.id) return jsonError("You cannot report your own account.", 400);

    const db = getDatabase();
    if (payload.data.reportedUserId) {
      const [target] = await db.select({ id: users.id }).from(users)
        .where(eq(users.id, payload.data.reportedUserId)).limit(1);
      if (!target) return jsonError("User not found.", 404);
    }
    if (payload.data.messageId) {
      const [message] = await db.select({ senderId: messages.senderId, conversationId: messages.conversationId })
        .from(messages).where(eq(messages.id, payload.data.messageId)).limit(1);
      if (!message || !(await getActiveMembership(user.id, message.conversationId))) {
        return jsonError("Message not found.", 404);
      }
    }
    const [report] = await db.insert(reports).values({
      reporterId: user.id,
      reportedUserId: payload.data.reportedUserId || null,
      messageId: payload.data.messageId || null,
      reason: payload.data.reason,
      details: payload.data.details || null
    }).returning({ id: reports.id, createdAt: reports.createdAt });
    return Response.json({ report }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    console.error("Report submission failed:", errorMessage(error));
    return jsonError("Report could not be submitted.", 500);
  }
}
