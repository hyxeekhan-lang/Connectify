import { and, eq, gt, or } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { blockedUsers, contacts, statuses, statusViews, userProfiles, users } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";
import { verifyUploadedAsset } from "@/lib/storage";

export const runtime = "nodejs";
const statusSchema = z.object({
  text: z.string().trim().max(700).default(""),
  media: z.object({
    publicId: z.string().min(1).max(255),
    fileName: z.string().trim().min(1).max(255),
    mimeType: z.string().regex(/^(image\/(avif|gif|jpeg|png|webp)|video\/(mp4|quicktime|webm))$/),
    sizeBytes: z.number().int().positive().max(25 * 1024 * 1024)
  }).optional(),
  visibility: z.enum(["everyone", "contacts", "nobody"]).default("contacts")
}).refine((value) => value.text.length > 0 || Boolean(value.media), {
  message: "Add some text or choose a photo or video for your status."
});

export async function GET(): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const db = getDatabase();
    const [activeContacts, blocks, activeStatuses, viewed] = await Promise.all([
      db.select({ ownerId: contacts.ownerId }).from(contacts).where(eq(contacts.contactId, user.id)),
      db.select({ blockerId: blockedUsers.blockerId, blockedId: blockedUsers.blockedId })
        .from(blockedUsers)
        .where(or(eq(blockedUsers.blockerId, user.id), eq(blockedUsers.blockedId, user.id))),
      db.select({
        id: statuses.id,
        userId: statuses.userId,
        kind: statuses.kind,
        text: statuses.text,
        storageKey: statuses.storageKey,
        visibility: statuses.visibility,
        expiresAt: statuses.expiresAt,
        createdAt: statuses.createdAt,
        fullName: users.fullName,
        username: users.username,
        photoUrl: userProfiles.photoUrl,
        showPhoto: userProfiles.showPhoto
      }).from(statuses)
        .innerJoin(users, eq(users.id, statuses.userId))
        .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
        .where(gt(statuses.expiresAt, new Date())),
      db.select({ statusId: statusViews.statusId }).from(statusViews).where(eq(statusViews.viewerId, user.id))
    ]);

    const contactIds = new Set(activeContacts.map((item) => item.ownerId));
    const blockedIds = new Set(blocks.map((item) => item.blockerId === user.id ? item.blockedId : item.blockerId));
    const viewedIds = new Set(viewed.map((item) => item.statusId));
    const visibleStatuses = activeStatuses.filter((status) => {
      if (blockedIds.has(status.userId) || (status.userId !== user.id && blockedIds.has(user.id))) return false;
      if (status.userId === user.id || status.visibility === "everyone") return true;
      return status.visibility === "contacts" && contactIds.has(status.userId);
    }).map((status) => {
      const isContact = contactIds.has(status.userId);
      const { showPhoto, storageKey, ...publicStatus } = status;
      return {
        ...publicStatus,
        mediaUrl: storageKey ? `/api/status/${status.id}/media` : null,
        photoUrl: showPhoto === "everyone" ||
          (showPhoto === "contacts" && isContact)
          ? status.photoUrl ? `/api/users/${status.userId}/photo` : null
          : null,
        viewedByMe: viewedIds.has(status.id)
      };
    });

    return Response.json({ statuses: visibleStatuses });
  } catch (error) {
    console.error("Status list failed:", errorMessage(error));
    return jsonError("Statuses could not be loaded.", 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const payload = statusSchema.safeParse(await request.json());
    if (!payload.success) return jsonError(payload.error.issues[0]?.message || "Status is invalid.", 400);
    const media = payload.data.media
      ? await verifyUploadedAsset(user.id, payload.data.media)
      : null;
    if (media && media.resourceType !== (payload.data.media?.mimeType.startsWith("image/") ? "image" : "video")) {
      return jsonError("Choose a valid photo or video for your status.", 415);
    }
    const now = new Date();
    const [status] = await getDatabase().insert(statuses).values({
      userId: user.id,
      kind: media ? (media.resourceType === "image" ? "image" : "video") : "text",
      text: payload.data.text || null,
      storageKey: media?.storageKey ?? null,
      visibility: payload.data.visibility,
      expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000)
    }).returning();
    return Response.json({ status }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    if (error instanceof Error && error.message === "FILE_TYPE_NOT_ALLOWED") return jsonError("This status media type is not allowed.", 415);
    if (error instanceof Error && error.message === "FILE_SIZE_NOT_ALLOWED") return jsonError("Status photos and videos must be 25 MB or smaller.", 413);
    if (error instanceof Error && error.message === "UPLOAD_OWNERSHIP_INVALID") return jsonError("The uploaded status media could not be verified.", 400);
    console.error("Status creation failed:", errorMessage(error));
    return jsonError(
      error instanceof Error && error.message.includes("Cloudinary storage is not configured")
        ? error.message
        : "Status could not be created.",
      error instanceof Error && error.message.includes("Cloudinary storage is not configured") ? 503 : 500
    );
  }
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const payload = z.object({ statusId: z.string().uuid() }).safeParse(await request.json());
    if (!payload.success) return jsonError("A valid status is required.", 400);
    const deleted = await getDatabase().delete(statuses).where(and(
      eq(statuses.id, payload.data.statusId),
      eq(statuses.userId, user.id)
    )).returning({ id: statuses.id });
    if (!deleted.length) return jsonError("Status not found.", 404);
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    console.error("Status deletion failed:", errorMessage(error));
    return jsonError("Status could not be deleted.", 500);
  }
}
