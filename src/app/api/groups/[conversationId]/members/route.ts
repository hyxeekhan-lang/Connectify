import { and, count, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getActiveMembership } from "@/lib/chat-service";
import { getDatabase } from "@/lib/db";
import { contacts, conversationMembers, users, userProfiles } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";
import { publishRealtimeEvent } from "@/lib/realtime";

export const runtime = "nodejs";

const memberSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), userId: z.string().uuid() }),
  z.object({ action: z.literal("remove"), userId: z.string().uuid() }),
  z.object({ action: z.literal("promote"), userId: z.string().uuid() }),
  z.object({ action: z.literal("demote"), userId: z.string().uuid() }),
  z.object({ action: z.literal("leave") })
]);

export async function GET(
  _request: Request,
  context: { params: Promise<{ conversationId: string }> }
): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const { conversationId } = await context.params;
    if (!z.string().uuid().safeParse(conversationId).success) return jsonError("Invalid group.", 400);
    const group = await getActiveMembership(user.id, conversationId);
    if (!group || group.type !== "group") return jsonError("Group not found.", 404);
    const members = await getDatabase()
      .select({
        id: users.id,
        fullName: users.fullName,
        username: users.username,
        photoUrl: userProfiles.photoUrl,
        about: userProfiles.about,
        showPhoto: userProfiles.showPhoto,
        showAbout: userProfiles.showAbout,
        role: conversationMembers.role,
        joinedAt: conversationMembers.joinedAt
      })
      .from(conversationMembers)
      .innerJoin(users, eq(users.id, conversationMembers.userId))
      .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(and(
        eq(conversationMembers.conversationId, conversationId),
        isNull(conversationMembers.leftAt)
      ));
    const contactOwners = await getDatabase().select({ ownerId: contacts.ownerId })
      .from(contacts).where(eq(contacts.contactId, user.id));
    const visibleContacts = new Set(contactOwners.map((item) => item.ownerId));
    return Response.json({
      members: members.map((member) => {
        const isContact = visibleContacts.has(member.id);
        const { showPhoto, showAbout, ...publicMember } = member;
        return {
          ...publicMember,
          photoUrl: showPhoto === "everyone" ||
            (showPhoto === "contacts" && isContact)
            ? member.photoUrl ? `/api/users/${member.id}/photo` : null
            : null,
          about: showAbout === "everyone" ||
            (showAbout === "contacts" && isContact)
            ? member.about
            : ""
        };
      })
    });
  } catch (error) {
    console.error("Group member list failed:", errorMessage(error));
    return jsonError("Group members could not be loaded.", 500);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ conversationId: string }> }
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const { conversationId } = await context.params;
    if (!z.string().uuid().safeParse(conversationId).success) return jsonError("Invalid group.", 400);
    const payload = memberSchema.safeParse(await request.json());
    if (!payload.success) return jsonError("Group member action is invalid.", 400);

    const db = getDatabase();
    const group = await getActiveMembership(user.id, conversationId);
    if (!group || group.type !== "group") return jsonError("Group not found.", 404);
    const targetUserId = payload.data.action === "leave" ? user.id : payload.data.userId;
    const adminAction = payload.data.action !== "leave";
    if (adminAction && group.role !== "admin") return jsonError("Only group administrators can manage members.", 403);

    const [target] = await db.select({ role: conversationMembers.role })
      .from(conversationMembers)
      .where(and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, targetUserId),
        isNull(conversationMembers.leftAt)
      ))
      .limit(1);

    if (payload.data.action === "add") {
      if (target) return jsonError("This user is already a group member.", 409);
      const [userRecord] = await db.select({ id: users.id }).from(users)
        .where(eq(users.id, targetUserId)).limit(1);
      if (!userRecord) return jsonError("User not found.", 404);
      const [previousMembership] = await db.select({ userId: conversationMembers.userId })
        .from(conversationMembers)
        .where(and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, targetUserId)
        ))
        .limit(1);
      if (previousMembership) {
        await db.update(conversationMembers).set({ leftAt: null, joinedAt: new Date(), role: "member" })
          .where(and(
            eq(conversationMembers.conversationId, conversationId),
            eq(conversationMembers.userId, targetUserId)
          ));
      } else {
        await db.insert(conversationMembers).values({ conversationId, userId: targetUserId, role: "member" });
      }
      await publishRealtimeEvent(conversationId, "conversation:settings", {
        conversationId,
        action: "member-added",
        userId: targetUserId
      });
      return Response.json({ success: true });
    }

    if (!target) return jsonError("Group member not found.", 404);
    if (payload.data.action === "promote" || payload.data.action === "demote") {
      if (targetUserId === user.id && payload.data.action === "demote") {
        const [admins] = await db.select({ total: count() }).from(conversationMembers)
          .where(and(
            eq(conversationMembers.conversationId, conversationId),
            eq(conversationMembers.role, "admin"),
            isNull(conversationMembers.leftAt)
          ));
        if (Number(admins?.total ?? 0) <= 1) return jsonError("A group must always have at least one administrator.", 409);
      }
      await db.update(conversationMembers)
        .set({ role: payload.data.action === "promote" ? "admin" : "member" })
        .where(and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, targetUserId)
        ));
      await publishRealtimeEvent(conversationId, "conversation:settings", {
        conversationId,
        action: payload.data.action,
        userId: targetUserId
      });
      return Response.json({ success: true });
    }

    if (target.role === "admin") {
      const [admins] = await db.select({ total: count() }).from(conversationMembers)
        .where(and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.role, "admin"),
          isNull(conversationMembers.leftAt)
        ));
      if (Number(admins?.total ?? 0) <= 1) return jsonError("Promote another administrator before leaving or removing this member.", 409);
    }
    await db.update(conversationMembers)
      .set({ leftAt: new Date() })
      .where(and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, targetUserId)
      ));
    await publishRealtimeEvent(conversationId, "conversation:settings", {
      conversationId,
      action: payload.data.action,
      userId: targetUserId
    });
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    console.error("Group membership update failed:", errorMessage(error));
    return jsonError("Group membership could not be updated.", 500);
  }
}
