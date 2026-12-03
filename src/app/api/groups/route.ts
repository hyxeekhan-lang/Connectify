import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { conversationMembers, conversationSettings, conversations, users } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";
import { publishRealtimeEvent } from "@/lib/realtime";
import { inArray } from "drizzle-orm";

export const runtime = "nodejs";

const groupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional(),
  memberIds: z.array(z.string().uuid()).max(99).default([])
});

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const payload = groupSchema.safeParse(await request.json());
    if (!payload.success) return jsonError(payload.error.issues[0]?.message || "Group details are invalid.", 400);

    const memberIds = [...new Set([user.id, ...payload.data.memberIds])];
    const db = getDatabase();
    const foundUsers = await db.select({ id: users.id }).from(users).where(inArray(users.id, memberIds));
    if (foundUsers.length !== memberIds.length) return jsonError("One or more group members could not be found.", 404);

    const [group] = await db.transaction(async (tx) => {
      const [created] = await tx.insert(conversations).values({
        type: "group",
        name: payload.data.name,
        description: payload.data.description || null,
        createdBy: user.id
      }).returning();
      await tx.insert(conversationMembers).values(memberIds.map((userId) => ({
        conversationId: created.id,
        userId,
        role: userId === user.id ? "admin" : "member"
      })));
      await tx.insert(conversationSettings).values(memberIds.map((userId) => ({
        conversationId: created.id,
        userId
      })));
      return [created];
    });

    await publishRealtimeEvent(group.id, "conversation:settings", {
      conversationId: group.id,
      action: "created"
    });
    return Response.json({ group }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    console.error("Group creation failed:", errorMessage(error));
    return jsonError("Group could not be created.", 500);
  }
}
