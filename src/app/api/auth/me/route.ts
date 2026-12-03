import { getCurrentUser } from "@/lib/auth/session";
import { errorMessage, jsonError } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    return Response.json({ user });
  } catch (error) {
    console.error("Session lookup failed:", errorMessage(error));
    return jsonError(
      error instanceof Error && error.message.includes("DATABASE_URL")
        ? error.message
        : "Session could not be checked.",
      error instanceof Error && error.message.includes("DATABASE_URL") ? 503 : 500
    );
  }
}
