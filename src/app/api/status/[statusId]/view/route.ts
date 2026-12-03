import { and, eq, gt, or } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { blockedUsers, contacts, statuses, statusViews } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ statusId: string }> }
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const { statusId } = await context.params;
    if (!z.string().uuid().safeParse(statusId).success) return jsonError("Status not found.", 404);

    const db = getDatabase();
    const [status] = await db.select({
      id: statuses.id,
      userId: statuses.userId,
      visibility: statuses.visibility
    }).from(statuses)
      .where(and(eq(statuses.id, statusId), gt(statuses.expiresAt, new Date())))
      .limit(1);
    if (!status) return jsonError("Status not found.", 404);

    let visible = status.userId === user.id || status.visibility === "everyone";
    if (status.visibility === "contacts") {
      const [contact] = await db.select({ ownerId: contacts.ownerId }).from(contacts)
        .where(and(eq(contacts.ownerId, status.userId), eq(contacts.contactId, user.id)))
        .limit(1);
      visible ||= Boolean(contact);
    }
    const [block] = await db.select({ blockerId: blockedUsers.blockerId }).from(blockedUsers)
      .where(or(
        and(eq(blockedUsers.blockerId, status.userId), eq(blockedUsers.blockedId, user.id)),
        and(eq(blockedUsers.blockerId, user.id), eq(blockedUsers.blockedId, status.userId))
      ))
      .limit(1);
    if (block) visible = false;
    if (!visible) return jsonError("Status not found.", 404);
    await db.insert(statusViews).values({ statusId, viewerId: user.id }).onConflictDoNothing();
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    console.error("Status view failed:", errorMessage(error));
    return jsonError("Status view could not be recorded.", 500);
  }
}
