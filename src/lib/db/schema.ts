import {
  boolean,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar
} from "drizzle-orm/pg-core";

const connectify = pgSchema("connectify");

export const conversationType = connectify.enum("conversation_type", ["direct", "group"]);
export const privacyVisibility = connectify.enum("privacy_visibility", ["everyone", "contacts", "nobody"]);
export const statusKind = connectify.enum("status_kind", ["text", "image", "video"]);

export const users = connectify.table(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: varchar("email", { length: 320 }).notNull(),
    username: varchar("username", { length: 32 }).notNull(),
    passwordHash: text("password_hash").notNull(),
    fullName: varchar("full_name", { length: 100 }).notNull(),
    phoneNumber: varchar("phone_number", { length: 32 }),
    phoneE164: varchar("phone_e164", { length: 16 }),
    phoneCountryCode: varchar("phone_country_code", { length: 2 }),
    phoneVerifiedAt: timestamp("phone_verified_at", { withTimezone: true }),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("users_email_unique").on(table.email),
    uniqueIndex("users_username_unique").on(table.username),
    uniqueIndex("users_phone_e164_unique").on(table.phoneE164),
    index("users_name_search_idx").on(table.fullName)
  ]
);

export const userProfiles = connectify.table("user_profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  photoUrl: text("photo_url"),
  photoResourceType: varchar("photo_resource_type", { length: 16 }),
  photoFormat: varchar("photo_format", { length: 16 }),
  about: varchar("about", { length: 256 }).default("Available").notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  isOnline: boolean("is_online").default(false).notNull(),
  showLastSeen: privacyVisibility("show_last_seen").default("contacts").notNull(),
  showOnline: privacyVisibility("show_online").default("everyone").notNull(),
  showPhoto: privacyVisibility("show_photo").default("everyone").notNull(),
  showAbout: privacyVisibility("show_about").default("everyone").notNull(),
  showPhone: privacyVisibility("show_phone").default("contacts").notNull(),
  discoverByPhone: boolean("discover_by_phone").default(false).notNull(),
  readReceipts: boolean("read_receipts").default(true).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
});

export const userSettings = connectify.table("user_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  allowNotifications: boolean("allow_notifications").default(true).notNull(),
  messageNotifications: boolean("message_notifications").default(true).notNull(),
  groupNotifications: boolean("group_notifications").default(true).notNull(),
  notificationSound: boolean("notification_sound").default(true).notNull(),
  allowIncomingCalls: boolean("allow_incoming_calls").default(true).notNull(),
  theme: varchar("theme", { length: 10 }).default("system").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
});

export const userSessions = connectify.table(
  "user_sessions",
  {
    tokenHash: varchar("token_hash", { length: 64 }).primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("user_sessions_user_idx").on(table.userId), index("user_sessions_expiry_idx").on(table.expiresAt)]
);

export const authAttempts = connectify.table(
  "auth_attempts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    keyHash: varchar("key_hash", { length: 64 }).notNull(),
    attemptedAt: timestamp("attempted_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("auth_attempts_key_time_idx").on(table.keyHash, table.attemptedAt)]
);

export const passwordResetTokens = connectify.table(
  "password_reset_tokens",
  {
    tokenHash: varchar("token_hash", { length: 64 }).primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("password_reset_tokens_user_idx").on(table.userId)]
);

export const conversations = connectify.table(
  "conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    type: conversationType("type").notNull(),
    name: varchar("name", { length: 100 }),
    description: varchar("description", { length: 500 }),
    imageUrl: text("image_url"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("conversations_updated_idx").on(table.updatedAt)]
);

export const conversationMembers = connectify.table(
  "conversation_members",
  {
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 16 }).default("member").notNull(),
    joinedAt: timestamp("joined_at", { withTimezone: true }).defaultNow().notNull(),
    leftAt: timestamp("left_at", { withTimezone: true })
  },
  (table) => [
    primaryKey({ columns: [table.conversationId, table.userId] }),
    index("conversation_members_user_idx").on(table.userId)
  ]
);

export const messages = connectify.table(
  "messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clientId: uuid("client_id"),
    body: text("body"),
    replyToId: uuid("reply_to_id"),
    forwardedFromId: uuid("forwarded_from_id"),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedForEveryone: boolean("deleted_for_everyone").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("messages_conversation_created_idx").on(table.conversationId, table.createdAt),
    index("messages_sender_created_idx").on(table.senderId, table.createdAt),
    uniqueIndex("messages_sender_client_unique").on(table.senderId, table.clientId)
  ]
);

export const messageReceipts = connectify.table(
  "message_receipts",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    readAt: timestamp("read_at", { withTimezone: true })
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.userId] }),
    index("message_receipts_user_read_idx").on(table.userId, table.readAt)
  ]
);

export const conversationSettings = connectify.table(
  "conversation_settings",
  {
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    isPinned: boolean("is_pinned").default(false).notNull(),
    pinnedMessageId: uuid("pinned_message_id"),
    isArchived: boolean("is_archived").default(false).notNull(),
    isMuted: boolean("is_muted").default(false).notNull(),
    isUnread: boolean("is_unread").default(false).notNull()
  },
  (table) => [primaryKey({ columns: [table.conversationId, table.userId] })]
);

export const hiddenMessages = connectify.table(
  "hidden_messages",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [primaryKey({ columns: [table.messageId, table.userId] })]
);

export const starredMessages = connectify.table(
  "starred_messages",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [primaryKey({ columns: [table.messageId, table.userId] })]
);

export const contacts = connectify.table(
  "contacts",
  {
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [primaryKey({ columns: [table.ownerId, table.contactId] })]
);

export const attachments = connectify.table(
  "attachments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    uploaderId: uuid("uploader_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    storageKey: text("storage_key").notNull(),
    resourceType: varchar("resource_type", { length: 16 }).notNull(),
    format: varchar("format", { length: 16 }).notNull(),
    fileName: varchar("file_name", { length: 255 }).notNull(),
    mimeType: varchar("mime_type", { length: 127 }).notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("attachments_message_idx").on(table.messageId)]
);

export const reactions = connectify.table(
  "reactions",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    emoji: varchar("emoji", { length: 32 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [primaryKey({ columns: [table.messageId, table.userId, table.emoji] })]
);

export const blockedUsers = connectify.table(
  "blocked_users",
  {
    blockerId: uuid("blocker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedId: uuid("blocked_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [primaryKey({ columns: [table.blockerId, table.blockedId] })]
);

export const notifications = connectify.table(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 32 }).notNull(),
    payload: jsonb("payload").$type<Record<string, string>>().default({}).notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("notifications_user_created_idx").on(table.userId, table.createdAt)]
);

export const pushSubscriptions = connectify.table(
  "push_subscriptions",
  {
    endpoint: text("endpoint").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    p256dh: varchar("p256dh", { length: 256 }).notNull(),
    auth: varchar("auth", { length: 256 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("push_subscriptions_user_idx").on(table.userId)]
);

export const reports = connectify.table("reports", {
  id: uuid("id").defaultRandom().primaryKey(),
  reporterId: uuid("reporter_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  reportedUserId: uuid("reported_user_id").references(() => users.id, { onDelete: "set null" }),
  messageId: uuid("message_id"),
  reason: varchar("reason", { length: 64 }).notNull(),
  details: varchar("details", { length: 1000 }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
});

export const statuses = connectify.table(
  "statuses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: statusKind("kind").notNull(),
    text: varchar("text", { length: 700 }),
    storageKey: text("storage_key"),
    visibility: privacyVisibility("visibility").default("contacts").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("statuses_expiry_idx").on(table.expiresAt), index("statuses_user_created_idx").on(table.userId, table.createdAt)]
);

export const statusViews = connectify.table(
  "status_views",
  {
    statusId: uuid("status_id")
      .notNull()
      .references(() => statuses.id, { onDelete: "cascade" }),
    viewerId: uuid("viewer_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    viewedAt: timestamp("viewed_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [primaryKey({ columns: [table.statusId, table.viewerId] })]
);
