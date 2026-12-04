import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { pushSubscriptions } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";
import { getWebPushPublicKey } from "@/lib/push-notifications";

export const runtime = "nodejs";

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(2048),
  keys: z.object({
    p256dh: z.string().min(16).max(256),
    auth: z.string().min(8).max(256)
  })
});

const endpointSchema = z.string().url().max(2048);
const endpointPayloadSchema = z.object({ endpoint: endpointSchema });
const pushServiceHosts = [
  "fcm.googleapis.com",
  "push.services.mozilla.com",
  "updates.push.services.mozilla.com",
  "push.apple.com",
  "wns.windows.com",
  "notify.windows.com"
];

function isSupportedPushEndpoint(endpoint: string): boolean {
  const url = new URL(endpoint);
  const hostname = url.hostname.toLowerCase();
  return url.protocol === "https:" &&
    pushServiceHosts.some((host) => hostname === host || hostname.endsWith(`.${host}`));
}

export async function GET(request: Request): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const endpoint = new URL(request.url).searchParams.get("endpoint");
    const parsedEndpoint = endpointSchema.safeParse(endpoint);
    if (!parsedEndpoint.success || !isSupportedPushEndpoint(parsedEndpoint.data)) {
      return jsonError("Push subscription endpoint is invalid.", 400);
    }
    const [subscription] = await getDatabase().select({
      endpoint: pushSubscriptions.endpoint
    }).from(pushSubscriptions).where(and(
      eq(pushSubscriptions.userId, user.id),
      eq(pushSubscriptions.endpoint, parsedEndpoint.data)
    )).limit(1);
    return Response.json(
      { subscribed: Boolean(subscription) },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("Push subscription status failed:", errorMessage(error));
    return jsonError("Push notification status could not be loaded.", 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    if (!getWebPushPublicKey()) {
      return jsonError("Background notifications are not configured on the server.", 503);
    }
    const payload = subscriptionSchema.safeParse(await request.json());
    if (!payload.success || !isSupportedPushEndpoint(payload.data.endpoint)) {
      return jsonError("Push subscription is invalid or unsupported.", 400);
    }
    const db = getDatabase();
    await db.insert(pushSubscriptions).values({
      endpoint: payload.data.endpoint,
      userId: user.id,
      p256dh: payload.data.keys.p256dh,
      auth: payload.data.keys.auth,
      updatedAt: new Date()
    }).onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: {
        userId: user.id,
        p256dh: payload.data.keys.p256dh,
        auth: payload.data.keys.auth,
        updatedAt: new Date()
      }
    });
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) {
      return jsonError(error.message, 403);
    }
    console.error("Push subscription save failed:", errorMessage(error));
    return jsonError("Background notifications could not be enabled.", 500);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const payload = endpointPayloadSchema.safeParse(await request.json());
    if (!payload.success || !isSupportedPushEndpoint(payload.data.endpoint)) {
      return jsonError("Push subscription endpoint is invalid.", 400);
    }
    await getDatabase().delete(pushSubscriptions)
      .where(and(
        eq(pushSubscriptions.userId, user.id),
        eq(pushSubscriptions.endpoint, payload.data.endpoint)
      ));
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) {
      return jsonError(error.message, 403);
    }
    console.error("Push subscription removal failed:", errorMessage(error));
    return jsonError("Background notifications could not be disabled.", 500);
  }
}
