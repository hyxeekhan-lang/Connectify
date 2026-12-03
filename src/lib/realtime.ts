import "server-only";

export type RealtimeEvent =
  | "message:new"
  | "message:edited"
  | "message:deleted"
  | "reaction:update"
  | "message:starred"
  | "message:read"
  | "message:delivered"
  | "conversation:settings"
  | "notification:new"
  | "status:new";

export type RealtimePublishResult = {
  published: boolean;
  reason?: string;
};

export async function publishRealtimeEvent(
  conversationId: string,
  event: RealtimeEvent,
  payload: unknown
): Promise<RealtimePublishResult> {
  const serviceUrl = process.env.REALTIME_SERVER_URL;
  const secret = process.env.REALTIME_SERVER_SECRET;
  if (!serviceUrl || !secret) {
    return {
      published: false,
      reason: "REALTIME_SERVER_URL and REALTIME_SERVER_SECRET are not configured."
    };
  }

  try {
    const response = await fetch(new URL("/internal/broadcast", serviceUrl), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ conversationId, event, payload }),
      cache: "no-store",
      signal: AbortSignal.timeout(3000)
    });
    if (!response.ok) {
      console.error("Realtime event publish was rejected:", response.status);
      return { published: false, reason: "Realtime service rejected the event." };
    }
    return { published: true };
  } catch {
    console.error("Realtime service could not be reached.");
    return { published: false, reason: "Realtime service is unreachable." };
  }
}
