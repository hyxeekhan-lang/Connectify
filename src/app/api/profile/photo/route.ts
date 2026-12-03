import { eq } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { userProfiles } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";
import { verifyUploadedAsset } from "@/lib/storage";

export const runtime = "nodejs";
const photoSchema = z.object({
  publicId: z.string().min(1).max(255),
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().regex(/^image\/(avif|gif|jpeg|png|webp)$/),
  sizeBytes: z.number().int().positive().max(10 * 1024 * 1024)
});

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const payload = photoSchema.safeParse(await request.json());
    if (!payload.success) return jsonError("Choose an image smaller than 10 MB.", 400);
    const asset = await verifyUploadedAsset(user.id, payload.data);
    if (asset.resourceType !== "image") return jsonError("Profile photos must be images.", 415);

    await getDatabase().update(userProfiles).set({
      photoUrl: asset.storageKey,
      photoResourceType: asset.resourceType,
      photoFormat: asset.format,
      updatedAt: new Date()
    }).where(eq(userProfiles.userId, user.id));
    return Response.json({ photoUrl: `/api/users/${user.id}/photo` });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    if (error instanceof Error && error.message === "UPLOAD_OWNERSHIP_INVALID") return jsonError("Uploaded photo could not be verified.", 400);
    if (error instanceof Error && error.message === "FILE_SIZE_NOT_ALLOWED") return jsonError("Profile photo must be smaller than 10 MB.", 413);
    console.error("Profile photo update failed:", errorMessage(error));
    return jsonError(
      error instanceof Error && error.message.includes("Cloudinary storage is not configured")
        ? error.message
        : "Profile photo could not be saved.",
      error instanceof Error && error.message.includes("Cloudinary storage is not configured") ? 503 : 500
    );
  }
}
