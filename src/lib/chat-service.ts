import "server-only";

import { createHash } from "node:crypto";
import { and, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDatabase } from "@/lib/db";
import {
  conversationMembers,
  conversations,
  conversationSettings,
  blockedUsers,
  attachments,
  contacts,
  messageReceipts,
  messages,
  notifications,
  userProfiles,
  userSettings,
  users
} from "@/lib/db/schema";

export type ChatSummary = {
  id: string;
  name: string;
  about: string;
  avatarUrl: string | null;
  online: boolean;
  unreadCount: number;
  isGroup: boolean;
  messages: [];
};

export function getDirectConversationId(firstUserId: string, secondUserId: string): string {
  const pair = [firstUserId, secondUserId].sort().join(":");
  const bytes = createHash("sha256").update(`connectify:direct:${pair}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export class ChatTargetNotFoundError extends Error {
  constructor() {
    super("User not found.");
    this.name = "ChatTargetNotFoundError";
  }
}

export class ChatNotAllowedError extends Error {
  constructor() {
    super("This conversation cannot be started.");
    this.name = "ChatNotAllowedError";
  }
}

export async function startDirectConversation(
  currentUserId: string,
  targetUserId: string
): Promise<{ chat: ChatSummary; created: boolean }> {
  if (targetUserId === currentUserId) throw new ChatNotAllowedError();

  const db = getDatabase();
  const [target] = await db.select({ id: users.id }).from(users)
    .where(eq(users.id, targetUserId)).limit(1);
  if (!target) throw new ChatTargetNotFoundError();

  const [block] = await db.select({ blockerId: blockedUsers.blockerId })
    .from(blockedUsers)
    .where(or(
      and(eq(blockedUsers.blockerId, currentUserId), eq(blockedUsers.blockedId, target.id)),
      and(eq(blockedUsers.blockerId, target.id), eq(blockedUsers.blockedId, currentUserId))
    ))
    .limit(1);
  if (block) throw new ChatNotAllowedError();

  const conversationId = getDirectConversationId(currentUserId, target.id);
  let created = false;
  await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(conversations)
      .values({ id: conversationId, type: "direct", createdBy: currentUserId })
      .onConflictDoNothing()
      .returning({ id: conversations.id });
    created = inserted.length > 0;
    await tx
      .insert(conversationMembers)
      .values([
        { conversationId, userId: currentUserId, role: "member" },
        { conversationId, userId: target.id, role: "member" }
      ])
      .onConflictDoUpdate({
        target: [conversationMembers.conversationId, conversationMembers.userId],
        set: { leftAt: null, joinedAt: new Date() }
      });
    await tx
      .insert(conversationSettings)
      .values([
        { conversationId, userId: currentUserId },
        { conversationId, userId: target.id }
      ])
      .onConflictDoNothing();
  });

  const chat = (await listUserChats(currentUserId)).find((item) => item.id === conversationId);
  if (!chat) throw new Error("Conversation could not be created.");
  return { chat, created };
}

export async function getActiveMembership(userId: string, conversationId: string) {
  const [membership] = await getDatabase()
    .select({
      conversationId: conversations.id,
      type: conversations.type,
      name: conversations.name,
      role: conversationMembers.role
    })
    .from(conversationMembers)
    .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
    .where(and(
      eq(conversationMembers.userId, userId),
      eq(conversationMembers.conversationId, conversationId),
      isNull(conversationMembers.leftAt)
    ))
    .limit(1);
  return membership ?? null;
}

export async function listUserChats(userId: string): Promise<ChatSummary[]> {
  const db = getDatabase();
  const currentMember = alias(conversationMembers, "current_member");
  const otherMember = alias(conversationMembers, "other_member");
  const otherUser = alias(users, "other_user");
  const otherProfile = alias(userProfiles, "other_profile");

  const memberships = await db
    .select({
      conversationId: conversations.id,
      type: conversations.type,
      groupName: conversations.name,
      updatedAt: conversations.updatedAt,
      otherId: otherUser.id,
      otherName: otherUser.fullName,
      otherUsername: otherUser.username,
      about: otherProfile.about,
      photoUrl: otherProfile.photoUrl,
      online: otherProfile.isOnline,
      showAbout: otherProfile.showAbout,
      showPhoto: otherProfile.showPhoto,
      showOnline: otherProfile.showOnline
    })
    .from(currentMember)
    .innerJoin(conversations, eq(conversations.id, currentMember.conversationId))
    .leftJoin(
      otherMember,
      and(
        eq(otherMember.conversationId, conversations.id),
        ne(otherMember.userId, userId),
        isNull(otherMember.leftAt)
      )
    )
    .leftJoin(otherUser, eq(otherUser.id, otherMember.userId))
    .leftJoin(otherProfile, eq(otherProfile.userId, otherUser.id))
    .where(and(
      eq(currentMember.userId, userId),
      isNull(currentMember.leftAt)
    ))
    .orderBy(desc(conversations.updatedAt))
    .limit(200);

  const conversationIds = [...new Set(memberships.map((membership) => membership.conversationId))];
  if (!conversationIds.length) return [];

  const unreadRows = await db
    .select({
      conversationId: messages.conversationId,
      unreadCount: sql<number>`count(*)::int`
    })
    .from(messageReceipts)
    .innerJoin(messages, eq(messages.id, messageReceipts.messageId))
    .where(and(
      eq(messageReceipts.userId, userId),
      isNull(messageReceipts.readAt),
      inArray(messages.conversationId, conversationIds),
      ne(messages.senderId, userId),
      isNull(messages.deletedAt)
    ))
    .groupBy(messages.conversationId);
  const unreadByConversation = new Map(unreadRows.map((row) => [row.conversationId, row.unreadCount]));
  const [contactOwners, blockedRows] = await Promise.all([
    db.select({ ownerId: contacts.ownerId }).from(contacts).where(eq(contacts.contactId, userId)),
    db.select({ blockerId: blockedUsers.blockerId, blockedId: blockedUsers.blockedId })
      .from(blockedUsers)
      .where(or(eq(blockedUsers.blockerId, userId), eq(blockedUsers.blockedId, userId)))
  ]);
  const contactOwnerIds = new Set(contactOwners.map((row) => row.ownerId));
  const blockedUserIds = new Set(blockedRows.map((row) =>
    row.blockerId === userId ? row.blockedId : row.blockerId
  ));

  const settings = await db
    .select({ conversationId: conversationSettings.conversationId, isArchived: conversationSettings.isArchived })
    .from(conversationSettings)
    .where(and(
      eq(conversationSettings.userId, userId),
      inArray(conversationSettings.conversationId, conversationIds)
    ));
  const archived = new Set(settings.filter((setting) => setting.isArchived).map((setting) => setting.conversationId));

  const chats = new Map<string, ChatSummary>();
  for (const row of memberships) {
    if (archived.has(row.conversationId)) continue;
    const isGroup = row.type === "group";
    if (!isGroup && chats.has(row.conversationId)) continue;
    const isContact = row.otherId ? contactOwnerIds.has(row.otherId) : false;
    const peerIsBlocked = row.otherId ? blockedUserIds.has(row.otherId) : false;
    chats.set(row.conversationId, {
      id: row.conversationId,
      name: isGroup ? row.groupName || "Group conversation" : row.otherName || row.otherUsername || "Connectify user",
      about: isGroup || row.showAbout === "everyone" || (row.showAbout === "contacts" && isContact)
        ? row.about || ""
        : "",
      avatarUrl: isGroup || peerIsBlocked || row.showPhoto === "nobody" ||
        (row.showPhoto === "contacts" && !isContact) || !row.photoUrl
        ? null
        : `/api/users/${row.otherId}/photo`,
      online: isGroup || peerIsBlocked || row.showOnline === "nobody" ||
        (row.showOnline === "contacts" && !isContact) ? false : Boolean(row.online),
      unreadCount: unreadByConversation.get(row.conversationId) || 0,
      isGroup,
      messages: []
    });
  }
  return [...chats.values()];
}

export async function persistMessage(input: {
  userId: string;
  conversationId: string;
  clientId: string;
  body: string;
  forwardedFromId?: string;
  replyToId?: string;
  attachments?: {
    storageKey: string;
    resourceType: string;
    format: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
  }[];
}) {
  const db = getDatabase();
  return db.transaction(async (tx) => {
    const membership = await tx
      .select({
        conversationId: conversationMembers.conversationId,
        type: conversations.type
      })
      .from(conversationMembers)
      .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
      .where(and(
        eq(conversationMembers.userId, input.userId),
        eq(conversationMembers.conversationId, input.conversationId),
        isNull(conversationMembers.leftAt)
      ))
      .limit(1);
    if (!membership.length) throw new Error("CONVERSATION_ACCESS_DENIED");
    if (input.replyToId) {
      const [replyTarget] = await tx.select({ id: messages.id }).from(messages)
        .where(and(
          eq(messages.id, input.replyToId),
          eq(messages.conversationId, input.conversationId),
          eq(messages.deletedForEveryone, false)
        ))
        .limit(1);
      if (!replyTarget) throw new Error("INVALID_REPLY_TARGET");
    }

    const activeMembers = await tx
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(and(
        eq(conversationMembers.conversationId, input.conversationId),
        isNull(conversationMembers.leftAt)
      ));
    if (membership[0].type === "direct" && activeMembers.length === 2) {
      const peerId = activeMembers.find((member) => member.userId !== input.userId)?.userId;
      if (peerId) {
        const [block] = await tx
          .select({ blockerId: blockedUsers.blockerId })
          .from(blockedUsers)
          .where(or(
            and(eq(blockedUsers.blockerId, peerId), eq(blockedUsers.blockedId, input.userId)),
            and(eq(blockedUsers.blockerId, input.userId), eq(blockedUsers.blockedId, peerId))
          ))
          .limit(1);
        if (block) throw new Error("USER_BLOCKED");
      }
    }

    const [existing] = await tx
      .select()
      .from(messages)
      .where(and(eq(messages.senderId, input.userId), eq(messages.clientId, input.clientId)))
      .limit(1);
    if (existing) return existing;

    const inserted = await tx
      .insert(messages)
      .values({
        conversationId: input.conversationId,
        senderId: input.userId,
        clientId: input.clientId,
        body: input.body,
        forwardedFromId: input.forwardedFromId,
        replyToId: input.replyToId
      })
      .onConflictDoNothing({ target: [messages.senderId, messages.clientId] })
      .returning();
    if (!inserted.length) {
      const [duplicate] = await tx
        .select()
        .from(messages)
        .where(and(eq(messages.senderId, input.userId), eq(messages.clientId, input.clientId)))
        .limit(1);
      if (!duplicate) throw new Error("MESSAGE_IDEMPOTENCY_CONFLICT");
      return duplicate;
    }
    const [message] = inserted;

    if (input.attachments?.length) {
      await tx.insert(attachments).values(input.attachments.map((file) => ({
        messageId: message.id,
        uploaderId: input.userId,
        ...file
      })));
    }

    const recipients = await tx
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(and(
        eq(conversationMembers.conversationId, input.conversationId),
        ne(conversationMembers.userId, input.userId),
        isNull(conversationMembers.leftAt)
      ));

    if (recipients.length) {
      await tx.insert(messageReceipts).values(recipients.map(({ userId }) => ({
        messageId: message.id,
        userId
      })));
      const [conversation] = await tx.select({ type: conversations.type })
        .from(conversations)
        .where(eq(conversations.id, input.conversationId))
        .limit(1);
      const preferences = await tx.select({
        userId: userSettings.userId,
        allowNotifications: userSettings.allowNotifications,
        messageNotifications: userSettings.messageNotifications,
        groupNotifications: userSettings.groupNotifications
      }).from(userSettings).where(inArray(
        userSettings.userId,
        recipients.map(({ userId }) => userId)
      ));
      const preferencesByUser = new Map(preferences.map((setting) => [setting.userId, setting]));
      const notifyRecipients = recipients.filter(({ userId }) => {
        const preference = preferencesByUser.get(userId);
        return !preference || (
          preference.allowNotifications &&
          (conversation?.type === "group" ? preference.groupNotifications : preference.messageNotifications)
        );
      });
      if (notifyRecipients.length) {
        await tx.insert(notifications).values(notifyRecipients.map(({ userId }) => ({
          userId,
          type: conversation?.type === "group" ? "group_message" : "message",
          payload: { conversationId: input.conversationId, messageId: message.id }
        })));
      }
      await tx.insert(conversationSettings)
        .values(recipients.map(({ userId }) => ({
          conversationId: input.conversationId,
          userId,
          isUnread: true
        })))
        .onConflictDoUpdate({
          target: [conversationSettings.conversationId, conversationSettings.userId],
          set: { isUnread: true }
        });
    }

    await tx
      .update(conversations)
      .set({ updatedAt: new Date() })
      .where(eq(conversations.id, input.conversationId));

    return message;
  });
}
