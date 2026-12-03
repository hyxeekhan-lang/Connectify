import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { notifications } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";

export const runtime = "nodejs";
const readSchema = z.object({ notificationId: z.string().uuid().optional(), all: z.boolean().optional() });

export async function GET(): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const items = await getDatabase().select().from(notifications)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.createdAt))
      .limit(100);
    return Response.json({ notifications: items });
  } catch (error) {
    console.error("Notification load failed:", errorMessage(error));
    return jsonError("Notifications could not be loaded.", 500);
  }
}

export async function PATCH(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const payload = readSchema.safeParse(await request.json());
    if (!payload.success || (!payload.data.all && !payload.data.notificationId)) {
      return jsonError("Choose a notification to mark as read.", 400);
    }
    const db = getDatabase();
    const conditions = [eq(notifications.userId, user.id), isNull(notifications.readAt)];
    if (payload.data.notificationId) conditions.push(eq(notifications.id, payload.data.notificationId));
    await db.update(notifications).set({ readAt: new Date() }).where(and(...conditions));
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    console.error("Notification update failed:", errorMessage(error));
    return jsonError("Notification could not be updated.", 500);
  }
}
