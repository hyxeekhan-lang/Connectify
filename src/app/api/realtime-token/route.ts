import { createRealtimeToken } from "@/lib/auth/session";
import { errorMessage, jsonError } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  try {
    return Response.json(
      { token: await createRealtimeToken() },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof Error && error.message === "AUTHENTICATION_REQUIRED") {
      return jsonError("Authentication required.", 401);
    }
    console.error("Realtime token issue failed:", errorMessage(error));
    return jsonError(
      error instanceof Error && error.message.includes("AUTH_SECRET")
        ? error.message
        : "Realtime connection is not available.",
      error instanceof Error && error.message.includes("AUTH_SECRET") ? 503 : 500
    );
  }
}
