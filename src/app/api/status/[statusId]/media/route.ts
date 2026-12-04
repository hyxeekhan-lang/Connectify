import { and, eq, gt, or } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { blockedUsers, contacts, statuses } from "@/lib/db/schema";
import { errorMessage, jsonError } from "@/lib/http";
import { getPrivateStatusMediaUrl } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ statusId: string }> }
): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const { statusId } = await context.params;
    if (!z.string().uuid().safeParse(statusId).success) return jsonError("Status not found.", 404);

    const db = getDatabase();
    const [status] = await db.select({
      userId: statuses.userId,
      kind: statuses.kind,
      storageKey: statuses.storageKey,
      visibility: statuses.visibility
    }).from(statuses)
      .where(and(eq(statuses.id, statusId), gt(statuses.expiresAt, new Date())))
      .limit(1);
    if (!status || !status.storageKey || (status.kind !== "image" && status.kind !== "video")) {
      return jsonError("Status media not found.", 404);
    }

    let visible = status.userId === user.id || status.visibility === "everyone";
    if (!visible && status.visibility === "contacts") {
      const [contact] = await db.select({ ownerId: contacts.ownerId }).from(contacts)
        .where(and(eq(contacts.ownerId, status.userId), eq(contacts.contactId, user.id)))
        .limit(1);
      visible = Boolean(contact);
    }
    const [block] = await db.select({ blockerId: blockedUsers.blockerId }).from(blockedUsers)
      .where(or(
        and(eq(blockedUsers.blockerId, status.userId), eq(blockedUsers.blockedId, user.id)),
        and(eq(blockedUsers.blockerId, user.id), eq(blockedUsers.blockedId, status.userId))
      ))
      .limit(1);
    if (!visible || block) return jsonError("Status media not found.", 404);

    const url = await getPrivateStatusMediaUrl(status.storageKey, status.userId, status.kind);
    return new Response(null, {
      status: 302,
      headers: { Location: url, "Cache-Control": "private, no-store" }
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UPLOAD_OWNERSHIP_INVALID") {
      return jsonError("Status media not found.", 404);
    }
    console.error("Status media access failed:", errorMessage(error));
    return jsonError(
      error instanceof Error && error.message.includes("Cloudinary storage is not configured")
        ? error.message
        : "Status media could not be accessed.",
      error instanceof Error && error.message.includes("Cloudinary storage is not configured") ? 503 : 500
    );
  }
}
