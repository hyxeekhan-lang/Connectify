import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { sendNotification, setVapidDetails } from "web-push";
import { getDatabase } from "@/lib/db";
import {
  conversationMembers,
  conversations,
  pushSubscriptions,
  userSettings
} from "@/lib/db/schema";

type PushPayload = {
  title: string;
  body: string;
  url: string;
  tag: string;
};

export function getWebPushPublicKey(): string | null {
  const publicKey = process.env.WEB_PUSH_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.WEB_PUSH_VAPID_PRIVATE_KEY?.trim();
  return publicKey && privateKey ? publicKey : null;
}

export async function sendMessagePushNotifications(input: {
  conversationId: string;
  senderId: string;
  messageId: string;
}): Promise<void> {
  const publicKey = getWebPushPublicKey();
  const privateKey = process.env.WEB_PUSH_VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return;

  setVapidDetails(
    process.env.WEB_PUSH_SUBJECT?.trim() || "https://connectify-ui-mu.vercel.app",
    publicKey,
    privateKey
  );

  const db = getDatabase();
  const recipients = await db
    .select({
      userId: conversationMembers.userId,
      conversationType: conversations.type
    })
    .from(conversationMembers)
    .innerJoin(
      conversations,
      eq(conversationMembers.conversationId, conversations.id)
    )
    .where(and(
      eq(conversationMembers.conversationId, input.conversationId),
      ne(conversationMembers.userId, input.senderId),
      isNull(conversationMembers.leftAt)
    ));
  if (!recipients.length) return;

  const recipientIds = recipients.map(({ userId }) => userId);
  const [preferences, subscriptions] = await Promise.all([
    db.select({
      userId: userSettings.userId,
      allowNotifications: userSettings.allowNotifications,
      messageNotifications: userSettings.messageNotifications,
      groupNotifications: userSettings.groupNotifications
    }).from(userSettings).where(inArray(userSettings.userId, recipientIds)),
    db.select().from(pushSubscriptions)
      .where(inArray(pushSubscriptions.userId, recipientIds))
  ]);
  const preferenceByUser = new Map(preferences.map((preference) => [
    preference.userId,
    preference
  ]));
  const eligibleUserIds = new Set(recipients
    .filter(({ userId, conversationType }) => {
      const preference = preferenceByUser.get(userId);
      return !preference || (
        preference.allowNotifications &&
        (conversationType === "group"
          ? preference.groupNotifications
          : preference.messageNotifications)
      );
    })
    .map(({ userId }) => userId));

  const payload: PushPayload = {
    title: "New message on Connectify",
    body: "You have a new message.",
    url: "/",
    tag: `connectify-message-${input.messageId}`
  };
  await Promise.all(subscriptions
    .filter(({ userId }) => eligibleUserIds.has(userId))
    .map(async (subscription) => {
      try {
        await sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: {
              p256dh: subscription.p256dh,
              auth: subscription.auth
            }
          },
          JSON.stringify(payload),
          { TTL: 60, urgency: "normal", timeout: 5000 }
        );
      } catch (error) {
        const statusCode =
          typeof error === "object" &&
          error !== null &&
          "statusCode" in error &&
          typeof error.statusCode === "number"
            ? error.statusCode
            : null;
        if (statusCode === 404 || statusCode === 410) {
          try {
            await db.delete(pushSubscriptions)
              .where(eq(pushSubscriptions.endpoint, subscription.endpoint));
          } catch (deleteError) {
            console.error(
              "Expired push subscription cleanup failed:",
              deleteError instanceof Error ? deleteError.message : "Unknown database error."
            );
          }
          return;
        }
        console.error(
          "Background message notification delivery failed:",
          statusCode ?? (error instanceof Error ? error.message : "Unknown push error.")
        );
      }
    }));
}
