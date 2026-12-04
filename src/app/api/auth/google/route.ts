import { eq } from "drizzle-orm";
import { z } from "zod";
import { createSession } from "@/lib/auth/session";
import {
  FirebaseConfigurationError,
  InvalidFirebaseTokenError,
  verifyGoogleIdentityToken
} from "@/lib/auth/firebase";
import { getDatabase } from "@/lib/db";
import { users } from "@/lib/db/schema";
import {
  assertSameOrigin,
  errorMessage,
  jsonError
} from "@/lib/http";

export const runtime = "nodejs";

const googleSignInSchema = z.object({
  idToken: z.string().min(1).max(8192)
});

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError("A valid Google sign-in token is required.", 400);
    }

    const parsed = googleSignInSchema.safeParse(body);
    if (!parsed.success) return jsonError("A valid Google sign-in token is required.", 400);

    let identity;
    try {
      identity = await verifyGoogleIdentityToken(parsed.data.idToken);
    } catch (error) {
      if (error instanceof InvalidFirebaseTokenError) {
        return jsonError("Google sign-in could not be verified. Please try again.", 401);
      }
      if (error instanceof FirebaseConfigurationError) {
        return jsonError(error.message, 503);
      }
      console.error("Firebase token verification failed:", errorMessage(error));
      return jsonError("Google sign-in is temporarily unavailable.", 503);
    }

    const db = getDatabase();
    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        username: users.username,
        fullName: users.fullName
      })
      .from(users)
      .where(eq(users.email, identity.email))
      .limit(1);

    if (!user) {
      return jsonError("Create an account with your email address before using Google sign-in.", 409);
    }

    await createSession(user.id);
    return Response.json({ user });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) {
      return jsonError(error.message, 403);
    }
    if (error instanceof Error && error.message.includes("DATABASE_URL")) {
      return jsonError(error.message, 503);
    }
    console.error("Google sign-in failed:", errorMessage(error));
    return jsonError("Google sign-in could not be completed.", 500);
  }
}
