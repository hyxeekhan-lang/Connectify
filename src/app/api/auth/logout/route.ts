import { revokeCurrentSession } from "@/lib/auth/session";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    await revokeCurrentSession();
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) {
      return jsonError(error.message, 403);
    }
    console.error("Logout failed:", errorMessage(error));
    return jsonError("Logout could not be completed.", 500);
  }
}
