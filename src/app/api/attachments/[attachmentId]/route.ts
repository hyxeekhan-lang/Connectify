import { and, eq, isNull, notInArray } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { attachments, conversationMembers, hiddenMessages, messages } from "@/lib/db/schema";
import { getPrivateDownloadUrl } from "@/lib/storage";
import { errorMessage, jsonError } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ attachmentId: string }> }
): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const { attachmentId } = await context.params;
    if (!z.string().uuid().safeParse(attachmentId).success) return jsonError("Attachment not found.", 404);
    const db = getDatabase();
    const [file] = await db
      .select({
        storageKey: attachments.storageKey,
        resourceType: attachments.resourceType,
        format: attachments.format,
        mimeType: attachments.mimeType
      })
      .from(attachments)
      .innerJoin(messages, eq(messages.id, attachments.messageId))
      .innerJoin(conversationMembers, and(
        eq(conversationMembers.conversationId, messages.conversationId),
        eq(conversationMembers.userId, user.id)
      ))
      .where(and(
        eq(attachments.id, attachmentId),
        eq(messages.deletedForEveryone, false),
        notInArray(
          attachments.messageId,
          db.select({ messageId: hiddenMessages.messageId })
            .from(hiddenMessages)
            .where(eq(hiddenMessages.userId, user.id))
        ),
        eq(conversationMembers.userId, user.id),
        isNull(conversationMembers.leftAt)
      ))
      .limit(1);
    if (!file) return jsonError("Attachment not found.", 404);
    const inlineAudio =
      new URL(request.url).searchParams.get("inline") === "1" &&
      file.mimeType.startsWith("audio/");
    const url = getPrivateDownloadUrl(
      file.storageKey,
      file.resourceType,
      file.format,
      file.mimeType,
      !inlineAudio && !file.mimeType.startsWith("image/")
    );
    return new Response(null, {
      status: 302,
      headers: { Location: url, "Cache-Control": "private, no-store" }
    });
  } catch (error) {
    console.error("Attachment access failed:", errorMessage(error));
    return jsonError("Attachment could not be accessed.", 500);
  }
}
