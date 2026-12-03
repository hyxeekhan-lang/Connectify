import { randomBytes } from "node:crypto";
import { hash } from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { createSession } from "@/lib/auth/session";
import { isRegistrationRateLimited } from "@/lib/auth/rate-limit";
import {
  FirebaseConfigurationError,
  InvalidFirebaseTokenError,
  verifyGoogleIdentityToken
} from "@/lib/auth/firebase";
import { getDatabase } from "@/lib/db";
import { userProfiles, userSettings, users } from "@/lib/db/schema";
import {
  assertSameOrigin,
  errorMessage,
  isUniqueConstraintError,
  jsonError,
  requestAddress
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
    let [user] = await db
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
      if (await isRegistrationRateLimited(identity.email, requestAddress(request))) {
        return jsonError("Too many registration attempts. Try again later.", 429);
      }

      const emailName = identity.email.split("@")[0] ?? "user";
      const usernameBase = emailName.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 23) || "user";
      const passwordHash = await hash(randomBytes(32).toString("base64url"), 12);

      for (let attempt = 0; attempt < 5; attempt += 1) {
        const username = `${usernameBase}_${randomBytes(4).toString("hex")}`;
        try {
          user = await db.transaction(async (tx) => {
            const [createdUser] = await tx
              .insert(users)
              .values({
                email: identity.email,
                username,
                passwordHash,
                fullName: identity.fullName,
                emailVerifiedAt: new Date()
              })
              .returning({
                id: users.id,
                email: users.email,
                username: users.username,
                fullName: users.fullName
              });
            await tx.insert(userProfiles).values({ userId: createdUser.id });
            await tx.insert(userSettings).values({ userId: createdUser.id });
            return createdUser;
          });
          break;
        } catch (error) {
          if (!isUniqueConstraintError(error)) throw error;
          [user] = await db
            .select({
              id: users.id,
              email: users.email,
              username: users.username,
              fullName: users.fullName
            })
            .from(users)
            .where(eq(users.email, identity.email))
            .limit(1);
          if (user) break;
        }
      }

      if (!user) throw new Error("Could not allocate a unique Connectify username.");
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
