import { and, desc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getActiveMembership, persistMessage } from "@/lib/chat-service";
import { getDatabase } from "@/lib/db";
import {
  attachments,
  conversationSettings,
  hiddenMessages,
  messageReceipts,
  messages,
  reactions,
  userProfiles
} from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";
import { verifyUploadedAsset } from "@/lib/storage";
import { publishRealtimeEvent } from "@/lib/realtime";
import { sendMessagePushNotifications } from "@/lib/push-notifications";

export const runtime = "nodejs";

const messageSchema = z.object({
  clientId: z.string().uuid(),
  body: z.string().trim().max(4000).default(""),
  attachments: z.array(z.object({
    publicId: z.string().min(1).max(255),
    fileName: z.string().trim().min(1).max(255),
    mimeType: z.string().min(1).max(127),
    sizeBytes: z.number().int().positive()
  })).max(5).default([]),
  replyToId: z.string().uuid().optional()
}).refine((value) => value.body.length > 0 || value.attachments.length > 0, "Add text or an attachment.");

export async function GET(
  request: Request,
  context: { params: Promise<{ conversationId: string }> }
): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const { conversationId } = await context.params;
    if (!z.string().uuid().safeParse(conversationId).success) return jsonError("Invalid conversation.", 400);
    if (!(await getActiveMembership(user.id, conversationId))) return jsonError("Conversation not found.", 404);

    const url = new URL(request.url);
    const rawLimit = Number(url.searchParams.get("limit") || 50);
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.trunc(rawLimit))) : 50;
    const beforeParam = url.searchParams.get("before");
    const before = beforeParam ? new Date(beforeParam) : undefined;
    if (before && Number.isNaN(before.getTime())) return jsonError("Invalid message cursor.", 400);

    const db = getDatabase();
    const conditions = [
      eq(messages.conversationId, conversationId),
      notInArray(
        messages.id,
        db.select({ messageId: hiddenMessages.messageId })
          .from(hiddenMessages)
          .where(eq(hiddenMessages.userId, user.id))
      )
    ];
    if (before) conditions.push(sql`${messages.createdAt} < ${before}`);
    const rows = await db
      .select()
      .from(messages)
      .where(and(...conditions))
      .orderBy(desc(messages.createdAt))
      .limit(limit);
    const chronological = rows.reverse();
    const ids = chronological.map((message) => message.id);

    let newlyReadMessageIds: string[] = [];
    if (ids.length) {
      const readUpdates = await db
        .update(messageReceipts)
        .set({ readAt: new Date(), deliveredAt: sql`coalesce(${messageReceipts.deliveredAt}, now())` })
        .where(and(
          eq(messageReceipts.userId, user.id),
          isNull(messageReceipts.readAt),
          inArray(messageReceipts.messageId, ids)
        ))
        .returning({ messageId: messageReceipts.messageId });
      newlyReadMessageIds = readUpdates.map((receipt) => receipt.messageId);
      await db.update(conversationSettings)
        .set({ isUnread: false })
        .where(and(
          eq(conversationSettings.userId, user.id),
          eq(conversationSettings.conversationId, conversationId)
        ));
    }
    if (newlyReadMessageIds.length) {
      const [viewerProfile] = await db.select({ readReceipts: userProfiles.readReceipts })
        .from(userProfiles).where(eq(userProfiles.userId, user.id)).limit(1);
      if (viewerProfile?.readReceipts !== false) {
        await publishRealtimeEvent(conversationId, "message:read", {
          conversationId,
          messageIds: newlyReadMessageIds,
          userId: user.id
        });
      }
    }

    const [files, receiptRows, reactionRows] = ids.length
      ? await Promise.all([
          db.select().from(attachments).where(inArray(attachments.messageId, ids)),
          db.select().from(messageReceipts).where(inArray(messageReceipts.messageId, ids)),
          db.select().from(reactions).where(inArray(reactions.messageId, ids))
        ])
      : [[], [], []];
    const receiptUserIds = [...new Set(receiptRows.map((receipt) => receipt.userId))];
    const receiptPreferences = receiptUserIds.length
      ? await db.select({ userId: userProfiles.userId, readReceipts: userProfiles.readReceipts })
        .from(userProfiles)
        .where(inArray(userProfiles.userId, receiptUserIds))
      : [];
    const readReceiptsByUser = new Map(receiptPreferences.map((preference) => [preference.userId, preference.readReceipts]));
    return Response.json({
      messages: chronological.map((message) => ({
        ...message,
        attachments: (message.deletedForEveryone
          ? []
          : files.filter((file) => file.messageId === message.id)
        ).map((file) => ({
          id: file.id,
          fileName: file.fileName,
          mimeType: file.mimeType,
          sizeBytes: file.sizeBytes,
          createdAt: file.createdAt,
          downloadUrl: `/api/attachments/${file.id}`
        })),
        receipts: receiptRows.filter((receipt) => receipt.messageId === message.id).map((receipt) => ({
          ...receipt,
          readAt: readReceiptsByUser.get(receipt.userId) === false ? null : receipt.readAt
        })),
        reactions: reactionRows.filter((reaction) => reaction.messageId === message.id)
      })),
      hasMore: rows.length === limit,
      nextCursor: chronological[0]?.createdAt.toISOString() ?? null
    });
  } catch (error) {
    console.error("Message history failed:", errorMessage(error));
    return jsonError(
      error instanceof Error && error.message.includes("DATABASE_URL")
        ? error.message
        : "Message history could not be loaded.",
      error instanceof Error && error.message.includes("DATABASE_URL") ? 503 : 500
    );
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ conversationId: string }> }
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const { conversationId } = await context.params;
    if (!z.string().uuid().safeParse(conversationId).success) return jsonError("Invalid conversation.", 400);
    const payload = messageSchema.safeParse(await request.json());
    if (!payload.success) return jsonError(payload.error.issues[0]?.message || "Message is invalid.", 400);
    const totalBytes = payload.data.attachments.reduce((total, file) => total + file.sizeBytes, 0);
    if (totalBytes > 25 * 1024 * 1024) return jsonError("Attachments in one message must total no more than 25 MB.", 413);
    const verifiedAttachments = await Promise.all(
      payload.data.attachments.map((file) => verifyUploadedAsset(user.id, file))
    );

    const message = await persistMessage({
      userId: user.id,
      conversationId,
      clientId: payload.data.clientId,
      body: payload.data.body,
      replyToId: payload.data.replyToId,
      attachments: verifiedAttachments
    });
    const storedAttachments = await getDatabase().select().from(attachments)
      .where(eq(attachments.messageId, message.id));
    const responseMessage = {
      ...message,
      attachments: storedAttachments.map((file) => ({
        id: file.id,
        fileName: file.fileName,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
        downloadUrl: `/api/attachments/${file.id}`
      }))
    };
    const realtime = await publishRealtimeEvent(conversationId, "message:new", responseMessage);
    try {
      await sendMessagePushNotifications({
        conversationId,
        senderId: user.id,
        messageId: message.id
      });
    } catch (error) {
      console.error("Background message notifications could not be dispatched:", errorMessage(error));
    }
    return Response.json({ message: responseMessage, realtime }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    if (error instanceof Error && error.message === "CONVERSATION_ACCESS_DENIED") return jsonError("Conversation not found.", 404);
    if (error instanceof Error && error.message === "USER_BLOCKED") return jsonError("Message could not be sent because a participant has blocked this conversation.", 403);
    if (error instanceof Error && error.message === "INVALID_REPLY_TARGET") return jsonError("Reply target is not in this conversation.", 400);
    if (error instanceof Error && error.message === "FILE_TYPE_NOT_ALLOWED") return jsonError("An attachment type is not allowed.", 415);
    if (error instanceof Error && error.message === "FILE_SIZE_NOT_ALLOWED") return jsonError("An attachment is too large.", 413);
    if (error instanceof Error && error.message === "UPLOAD_OWNERSHIP_INVALID") return jsonError("An attachment could not be verified.", 400);
    console.error("Message send failed:", errorMessage(error));
    return jsonError(
      error instanceof Error && (error.message.includes("DATABASE_URL") || error.message.includes("Cloudinary storage is not configured"))
        ? error.message
        : "Message could not be sent.",
      error instanceof Error && (error.message.includes("DATABASE_URL") || error.message.includes("Cloudinary storage is not configured")) ? 503 : 500
    );
  }
}
