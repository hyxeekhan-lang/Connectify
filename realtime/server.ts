import "dotenv/config";

import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { and, eq, gt, inArray, isNull, ne } from "drizzle-orm";
import { jwtVerify } from "jose";
import { Server, type Socket } from "socket.io";
import { z } from "zod";
import { getDatabase } from "../src/lib/db";
import {
  conversationMembers,
  contacts,
  messageReceipts,
  messages,
  userProfiles,
  userSettings,
  userSessions
} from "../src/lib/db/schema";
import { getActiveMembership, persistMessage } from "../src/lib/chat-service";

type Acknowledge = (result: { ok: boolean; data?: unknown; error?: string }) => void;
type ClientToServerEvents = {
  "conversation:join": (input: unknown, acknowledge?: Acknowledge) => void;
  "message:send": (input: unknown, acknowledge?: Acknowledge) => void;
  "typing:start": (input: unknown) => void;
  "typing:stop": (input: unknown) => void;
  "message:read": (input: unknown, acknowledge?: Acknowledge) => void;
  "call:offer": (input: unknown, acknowledge?: Acknowledge) => void;
  "call:answer": (input: unknown) => void;
  "call:ice": (input: unknown) => void;
  "call:end": (input: unknown) => void;
};
type ServerToClientEvents = {
  "presence:update": (data: unknown) => void;
  "message:delivered": (data: unknown) => void;
  "message:new": (data: unknown) => void;
  "message:edited": (data: unknown) => void;
  "message:deleted": (data: unknown) => void;
  "reaction:update": (data: unknown) => void;
  "message:starred": (data: unknown) => void;
  "conversation:settings": (data: unknown) => void;
  "notification:new": (data: unknown) => void;
  "status:new": (data: unknown) => void;
  "typing:start": (data: unknown) => void;
  "typing:stop": (data: unknown) => void;
  "message:read": (data: unknown) => void;
  "call:offer": (data: unknown) => void;
  "call:answer": (data: unknown) => void;
  "call:ice": (data: unknown) => void;
  "call:end": (data: unknown) => void;
};
type SocketData = {
  userId: string;
  sessionKey: string;
  allowedConversations: Set<string>;
  eventTimes?: number[];
  sessionCheckedAt?: number;
};
type RealtimeSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
const broadcastSchema = z.object({
  conversationId: z.string().uuid(),
  event: z.enum([
    "message:new", "message:edited", "message:deleted", "reaction:update",
    "message:starred", "message:read", "message:delivered", "conversation:settings",
    "notification:new", "status:new"
  ]),
  payload: z.unknown()
});

const port = Number(process.env.REALTIME_PORT || 3001);
const origin = process.env.APP_ORIGIN;
const messageSchema = z.object({
  conversationId: z.string().uuid(),
  clientId: z.string().uuid(),
  body: z.string().trim().min(1).max(4000)
});
const conversationSchema = z.object({ conversationId: z.string().uuid() });
const callSchema = z.object({
  conversationId: z.string().uuid(),
  callId: z.string().uuid(),
  kind: z.enum(["voice", "video"]),
  sdp: z.string().max(65536).optional(),
  candidate: z.unknown().optional()
});

if (!origin) throw new Error("APP_ORIGIN is required to start the realtime server.");
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required to start the realtime server.");
}
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("REALTIME_PORT must be a valid TCP port.");
}
const realtimeAuthSecret = process.env.REALTIME_AUTH_SECRET ?? process.env.AUTH_SECRET;
if (!realtimeAuthSecret || realtimeAuthSecret.length < 32) {
  throw new Error("REALTIME_AUTH_SECRET must contain at least 32 characters.");
}
if (!process.env.REALTIME_SERVER_SECRET || process.env.REALTIME_SERVER_SECRET.length < 32) {
  throw new Error("REALTIME_SERVER_SECRET must contain at least 32 characters.");
}

const httpServer = createServer(async (request, response) => {
  if (request.method === "GET" && request.url === "/") {
    response.writeHead(200, { "Content-Type": "application/json" }).end(
      JSON.stringify({
        service: "Connectify Realtime",
        status: "ok",
        health: "/health"
      })
    );
    return;
  }
  if (request.method === "GET" && request.url === "/health") {
    response.writeHead(200, { "Content-Type": "application/json" }).end('{"status":"ok"}');
    return;
  }
  if (request.method !== "POST" || request.url !== "/internal/broadcast") {
    response.writeHead(404).end();
    return;
  }
  const expected = process.env.REALTIME_SERVER_SECRET;
  const supplied = request.headers.authorization?.replace(/^Bearer\s+/i, "") || "";
  const expectedBytes = Buffer.from(expected || "");
  const suppliedBytes = Buffer.from(supplied);
  if (suppliedBytes.length !== expectedBytes.length ||
    !timingSafeEqual(suppliedBytes, expectedBytes)) {
    response.writeHead(401).end();
    return;
  }
  let body = "";
  let bodyBytes = 0;
  for await (const chunk of request) {
    bodyBytes += Buffer.byteLength(chunk);
    if (bodyBytes > 128 * 1024) {
      response.writeHead(413).end();
      return;
    }
    body += chunk.toString();
  }
  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(body);
  } catch {
    response.writeHead(400).end();
    return;
  }
  const payload = broadcastSchema.safeParse(parsedBody);
  if (!payload.success) {
    response.writeHead(400).end();
    return;
  }
  try {
    if (!(await getActiveMembershipFromAny(payload.data.conversationId))) {
      response.writeHead(404).end();
      return;
    }
    await emitToMembers(payload.data.conversationId, payload.data.event, payload.data.payload);
    response.writeHead(204).end();
  } catch (error) {
    console.error("Realtime broadcast failed:", error);
    response.writeHead(503).end();
  }
});
const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(httpServer, {
  cors: { origin, credentials: true, methods: ["GET", "POST"] },
  maxHttpBufferSize: 64 * 1024,
  transports: ["websocket", "polling"]
});

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (typeof token !== "string") throw new Error("Token required.");
    const secret = new TextEncoder().encode(realtimeAuthSecret);
    const { payload } = await jwtVerify(token, secret, {
      audience: "connectify-realtime",
      issuer: "connectify"
    });
    if (typeof payload.sub !== "string" || typeof payload.sessionKey !== "string") {
      throw new Error("Invalid token claims.");
    }
    const [session] = await getDatabase()
      .select({ userId: userSessions.userId })
      .from(userSessions)
      .where(and(
        eq(userSessions.tokenHash, payload.sessionKey),
        eq(userSessions.userId, payload.sub),
        gt(userSessions.expiresAt, new Date())
      ))
      .limit(1);
    if (!session) throw new Error("Session revoked.");

    socket.data.userId = payload.sub;
    socket.data.sessionKey = payload.sessionKey;
    socket.data.sessionCheckedAt = Date.now();
    socket.data.allowedConversations = new Set();
    next();
  } catch {
    next(new Error("Unauthorized"));
  }
});

async function activeMembers(conversationId: string): Promise<string[]> {
  const members = await getDatabase()
    .select({ userId: conversationMembers.userId })
    .from(conversationMembers)
    .where(and(
      eq(conversationMembers.conversationId, conversationId),
      isNull(conversationMembers.leftAt)
    ));
  return members.map((member) => member.userId);
}

async function getActiveMembershipFromAny(conversationId: string): Promise<boolean> {
  return (await activeMembers(conversationId)).length > 0;
}

async function emitToMembers(
  conversationId: string,
  event: keyof ServerToClientEvents,
  data: unknown,
  exceptUserId?: string
): Promise<void> {
  const members = await activeMembers(conversationId);
  for (const memberId of members) {
    if (memberId !== exceptUserId) io.to(`user:${memberId}`).emit(event, data);
  }
}

async function updatePresence(userId: string, isOnline: boolean): Promise<void> {
  const updatedAt = new Date();
  await getDatabase().update(userProfiles).set(
    isOnline
      ? { isOnline: true, updatedAt }
      : { isOnline: false, lastSeenAt: updatedAt, updatedAt }
  ).where(eq(userProfiles.userId, userId));

  const db = getDatabase();
  const [profile] = await db.select({ showOnline: userProfiles.showOnline })
    .from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1);
  if (!profile || profile.showOnline === "nobody") return;
  const memberships = await db.select({
    conversationId: conversationMembers.conversationId
  }).from(conversationMembers).where(and(
    eq(conversationMembers.userId, userId),
    isNull(conversationMembers.leftAt)
  ));
  for (const item of memberships) {
    const members = await activeMembers(item.conversationId);
    let recipients = members.filter((memberId) => memberId !== userId);
    if (profile.showOnline === "contacts") {
      const ownerContacts = await db.select({ contactId: contacts.contactId }).from(contacts)
        .where(and(eq(contacts.ownerId, userId), inArray(contacts.contactId, recipients)));
      const allowed = new Set(ownerContacts.map((contact) => contact.contactId));
      recipients = recipients.filter((memberId) => allowed.has(memberId));
    }
    for (const memberId of recipients) {
      io.to(`user:${memberId}`).emit("presence:update", { userId, isOnline });
    }
  }
}

async function checkSession(socket: RealtimeSocket): Promise<boolean> {
  const now = Date.now();
  if (now - (socket.data.sessionCheckedAt ?? 0) < 15_000) return true;
  try {
    const [session] = await getDatabase()
      .select({ tokenHash: userSessions.tokenHash })
      .from(userSessions)
      .where(and(
        eq(userSessions.tokenHash, socket.data.sessionKey),
        eq(userSessions.userId, socket.data.userId),
        gt(userSessions.expiresAt, new Date())
      ))
      .limit(1);
    if (!session) {
      socket.disconnect(true);
      return false;
    }
    socket.data.sessionCheckedAt = now;
    return true;
  } catch (error) {
    console.error("Realtime session check failed:", error);
    socket.disconnect(true);
    return false;
  }
}

async function consumeEvent(socket: RealtimeSocket): Promise<boolean> {
  const now = Date.now();
  const events = socket.data.eventTimes ?? [];
  const current = events.filter((time) => now - time < 10_000);
  if (current.length >= 60) return false;
  current.push(now);
  socket.data.eventTimes = current;

  return checkSession(socket);
}

io.on("connection", async (socket) => {
  const client = socket as RealtimeSocket;
  const userRoom = `user:${client.data.userId}`;
  const sessionCheckTimer = setInterval(() => {
    void checkSession(client);
  }, 15_000);
  await client.join(userRoom);
  const sessions = await io.in(userRoom).fetchSockets();
  if (sessions.length === 1) await updatePresence(client.data.userId, true);

  client.on("conversation:join", async (input: unknown, acknowledge?: Acknowledge) => {
    if (!(await consumeEvent(client))) return acknowledge?.({ ok: false, error: "Session expired or rate limit exceeded." });
    const payload = conversationSchema.safeParse(input);
    if (!payload.success) return acknowledge?.({ ok: false, error: "Invalid conversation." });
    const membership = await getActiveMembership(client.data.userId, payload.data.conversationId);
    if (!membership) return acknowledge?.({ ok: false, error: "Conversation not found." });
    if (
      !client.data.allowedConversations.has(payload.data.conversationId) &&
      client.data.allowedConversations.size >= 100
    ) {
      return acknowledge?.({ ok: false, error: "Too many active conversations." });
    }
    client.data.allowedConversations.add(payload.data.conversationId);

    const pending = await getDatabase()
      .select({ messageId: messageReceipts.messageId })
      .from(messageReceipts)
      .innerJoin(messages, eq(messages.id, messageReceipts.messageId))
      .where(and(
        eq(messages.conversationId, payload.data.conversationId),
        ne(messages.senderId, client.data.userId),
        eq(messageReceipts.userId, client.data.userId),
        isNull(messageReceipts.deliveredAt)
      ));
    if (pending.length) {
      const messageIds = pending.map((item) => item.messageId);
      await getDatabase().update(messageReceipts)
        .set({ deliveredAt: new Date() })
        .where(and(eq(messageReceipts.userId, client.data.userId), inArray(messageReceipts.messageId, messageIds)));
      await emitToMembers(payload.data.conversationId, "message:delivered", {
        conversationId: payload.data.conversationId,
        messageIds,
        userId: client.data.userId
      });
    }
    acknowledge?.({ ok: true });
  });

  client.on("message:send", async (input: unknown, acknowledge?: Acknowledge) => {
    if (!(await consumeEvent(client))) return acknowledge?.({ ok: false, error: "Session expired or rate limit exceeded." });
    const payload = messageSchema.safeParse(input);
    if (!payload.success) return acknowledge?.({ ok: false, error: "Invalid message." });
    const { conversationId, clientId, body } = payload.data;
    if (!client.data.allowedConversations.has(conversationId)) {
      return acknowledge?.({ ok: false, error: "Join the conversation before sending." });
    }
    try {
      const message = await persistMessage({
        userId: client.data.userId,
        conversationId,
        clientId,
        body
      });
      acknowledge?.({ ok: true, data: message });
      await emitToMembers(conversationId, "message:new", message, client.data.userId);
    } catch (error) {
      acknowledge?.({
        ok: false,
        error: error instanceof Error && error.message === "CONVERSATION_ACCESS_DENIED"
          ? "Conversation access was revoked."
          : "Message could not be saved."
      });
    }
  });

  for (const event of ["typing:start", "typing:stop"] as const) {
    client.on(event, async (input: unknown) => {
      if (!(await consumeEvent(client))) return;
      const payload = conversationSchema.safeParse(input);
      if (!payload.success || !client.data.allowedConversations.has(payload.data.conversationId)) return;
      if (!(await getActiveMembership(client.data.userId, payload.data.conversationId))) {
        client.data.allowedConversations.delete(payload.data.conversationId);
        return;
      }
      await emitToMembers(payload.data.conversationId, event, {
        conversationId: payload.data.conversationId,
        userId: client.data.userId
      }, client.data.userId);
    });
  }

  client.on("call:offer", async (input: unknown, acknowledge?: Acknowledge) => {
    if (!(await consumeEvent(client))) {
      return acknowledge?.({ ok: false, error: "Session expired or rate limit exceeded." });
    }
    const payload = callSchema.safeParse(input);
    if (!payload.success) {
      return acknowledge?.({ ok: false, error: "The call request was invalid." });
    }
    if (!(await getActiveMembership(client.data.userId, payload.data.conversationId))) {
      return acknowledge?.({ ok: false, error: "You no longer have access to this conversation." });
    }

    const members = await activeMembers(payload.data.conversationId);
    let delivered = false;
    for (const memberId of members) {
      if (memberId === client.data.userId) continue;
      const recipientSockets = await io.in(`user:${memberId}`).fetchSockets();
      const [setting] = await getDatabase().select({ allowIncomingCalls: userSettings.allowIncomingCalls })
        .from(userSettings).where(eq(userSettings.userId, memberId)).limit(1);
      if (recipientSockets.length === 0 || setting?.allowIncomingCalls === false) continue;
      io.to(`user:${memberId}`).emit("call:offer", {
        ...payload.data,
        callerId: client.data.userId
      });
      delivered = true;
    }

    acknowledge?.({
      ok: delivered,
      error: delivered
        ? undefined
        : "The other person must be signed in and have incoming calls enabled."
    });
  });

  for (const event of ["call:answer", "call:ice", "call:end"] as const) {
    client.on(event, async (input: unknown) => {
      if (!(await consumeEvent(client))) return;
      const payload = callSchema.safeParse(input);
      if (!payload.success) return;
      if (!(await getActiveMembership(client.data.userId, payload.data.conversationId))) {
        return;
      }
      await emitToMembers(payload.data.conversationId, event, {
        ...payload.data,
        callerId: client.data.userId
      }, client.data.userId);
    });
  }

  client.on("message:read", async (input: unknown, acknowledge?: Acknowledge) => {
    if (!(await consumeEvent(client))) return acknowledge?.({ ok: false, error: "Session expired or rate limit exceeded." });
    const payload = conversationSchema.safeParse(input);
    if (!payload.success || !client.data.allowedConversations.has(payload.data.conversationId)) {
      return acknowledge?.({ ok: false, error: "Conversation not found." });
    }
    if (!(await getActiveMembership(client.data.userId, payload.data.conversationId))) {
      return acknowledge?.({ ok: false, error: "Conversation access was revoked." });
    }
    const pending = await getDatabase()
      .select({ messageId: messageReceipts.messageId })
      .from(messageReceipts)
      .innerJoin(messages, eq(messages.id, messageReceipts.messageId))
      .where(and(
        eq(messages.conversationId, payload.data.conversationId),
        eq(messageReceipts.userId, client.data.userId),
        isNull(messageReceipts.readAt)
      ));
    if (pending.length) {
      const messageIds = pending.map((item) => item.messageId);
      await getDatabase().update(messageReceipts)
        .set({ readAt: new Date(), deliveredAt: new Date() })
        .where(and(
          eq(messageReceipts.userId, client.data.userId),
          inArray(messageReceipts.messageId, messageIds)
        ));
      const [profile] = await getDatabase().select({ readReceipts: userProfiles.readReceipts })
        .from(userProfiles).where(eq(userProfiles.userId, client.data.userId)).limit(1);
      if (profile?.readReceipts) {
        await emitToMembers(payload.data.conversationId, "message:read", {
          conversationId: payload.data.conversationId,
          messageIds,
          userId: client.data.userId
        });
      }
    }
    acknowledge?.({ ok: true });
  });

  client.on("disconnect", async () => {
    clearInterval(sessionCheckTimer);
    const remaining = await io.in(userRoom).fetchSockets();
    if (!remaining.length) await updatePresence(client.data.userId, false);
  });
});

httpServer.listen(port, "0.0.0.0", () => {
  console.log(`Connectify realtime service listening on port ${port}.`);
});
