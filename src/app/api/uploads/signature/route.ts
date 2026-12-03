import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { signUpload } from "@/lib/storage";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";

export const runtime = "nodejs";
const uploadSchema = z.object({
  mimeType: z.string().min(1).max(127),
  sizeBytes: z.number().int().positive(),
  fileName: z.string().trim().min(1).max(255)
});

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const payload = uploadSchema.safeParse(await request.json());
    if (!payload.success) return jsonError("Upload file details are invalid.", 400);
    return Response.json(signUpload(user.id, payload.data.mimeType, payload.data.sizeBytes));
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    if (error instanceof Error && error.message === "FILE_TYPE_NOT_ALLOWED") return jsonError("This file type is not allowed.", 415);
    if (error instanceof Error && error.message === "FILE_SIZE_NOT_ALLOWED") return jsonError("File must be smaller than 25 MB.", 413);
    console.error("Upload signature generation failed:", errorMessage(error));
    return jsonError(
      error instanceof Error && error.message.includes("Cloudinary storage is not configured")
        ? error.message
        : "Upload could not be prepared.",
      error instanceof Error && error.message.includes("Cloudinary storage is not configured") ? 503 : 500
    );
  }
}
