import { and, eq, or } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { blockedUsers, contacts, userProfiles } from "@/lib/db/schema";
import { getPrivateDownloadUrl } from "@/lib/storage";
import { errorMessage, jsonError } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ userId: string }> }
): Promise<Response> {
  try {
    const viewer = await getCurrentUser();
    if (!viewer) return jsonError("Authentication required.", 401);
    const { userId } = await context.params;
    if (!z.string().uuid().safeParse(userId).success) return jsonError("Photo not found.", 404);
    const db = getDatabase();
    const [profile] = await db.select({
      photoUrl: userProfiles.photoUrl,
      resourceType: userProfiles.photoResourceType,
      format: userProfiles.photoFormat,
      visibility: userProfiles.showPhoto
    }).from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1);
    if (!profile?.photoUrl || !profile.resourceType || !profile.format) return jsonError("Photo not found.", 404);

    let visible = viewer.id === userId || profile.visibility === "everyone";
    if (profile.visibility === "contacts") {
      const [contact] = await db.select({ ownerId: contacts.ownerId }).from(contacts)
        .where(and(eq(contacts.ownerId, userId), eq(contacts.contactId, viewer.id)))
        .limit(1);
      visible ||= Boolean(contact);
    }
    const [block] = await db.select({ blockerId: blockedUsers.blockerId }).from(blockedUsers)
      .where(or(
        and(eq(blockedUsers.blockerId, viewer.id), eq(blockedUsers.blockedId, userId)),
        and(eq(blockedUsers.blockerId, userId), eq(blockedUsers.blockedId, viewer.id))
      ))
      .limit(1);
    if (!visible || block) return jsonError("Photo not found.", 404);

    const url = getPrivateDownloadUrl(profile.photoUrl, profile.resourceType, profile.format, "image/*");
    return new Response(null, {
      status: 302,
      headers: { Location: url, "Cache-Control": "private, no-store" }
    });
  } catch (error) {
    console.error("Profile photo access failed:", errorMessage(error));
    return jsonError("Photo could not be accessed.", 500);
  }
}
