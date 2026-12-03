import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { blockedUsers, users } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";

export const runtime = "nodejs";
const blockSchema = z.object({ userId: z.string().uuid() });

export async function GET(): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const blocked = await getDatabase()
      .select({
        id: users.id,
        fullName: users.fullName,
        username: users.username,
        createdAt: blockedUsers.createdAt
      })
      .from(blockedUsers)
      .innerJoin(users, eq(users.id, blockedUsers.blockedId))
      .where(eq(blockedUsers.blockerId, user.id));
    return Response.json({ blocked });
  } catch (error) {
    console.error("Blocked users load failed:", errorMessage(error));
    return jsonError("Blocked users could not be loaded.", 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const payload = blockSchema.safeParse(await request.json());
    if (!payload.success || payload.data.userId === user.id) return jsonError("A valid contact is required.", 400);
    const [target] = await getDatabase().select({ id: users.id }).from(users)
      .where(eq(users.id, payload.data.userId)).limit(1);
    if (!target) return jsonError("User not found.", 404);
    await getDatabase().insert(blockedUsers)
      .values({ blockerId: user.id, blockedId: target.id })
      .onConflictDoNothing();
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    console.error("Block user failed:", errorMessage(error));
    return jsonError("Contact could not be blocked.", 500);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const payload = blockSchema.safeParse(await request.json());
    if (!payload.success) return jsonError("A valid contact is required.", 400);
    await getDatabase().delete(blockedUsers).where(and(
      eq(blockedUsers.blockerId, user.id),
      eq(blockedUsers.blockedId, payload.data.userId)
    ));
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    console.error("Unblock user failed:", errorMessage(error));
    return jsonError("Contact could not be unblocked.", 500);
  }
}
