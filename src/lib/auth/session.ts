import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { SignJWT } from "jose";
import { cookies } from "next/headers";
import { getDatabase } from "@/lib/db";
import { userProfiles, userSessions, users } from "@/lib/db/schema";

export const SESSION_COOKIE = "connectify_session";
const REMEMBERED_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export type AuthenticatedUser = {
  id: string;
  email: string;
  username: string;
  fullName: string;
  phoneNumber: string | null;
  phoneCountryCode: string | null;
  phoneVerifiedAt: Date | null;
  photoUrl: string | null;
  about: string;
};

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string, remember = false): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + (remember ? REMEMBERED_SESSION_TTL_MS : SESSION_TTL_MS));
  const db = getDatabase();

  await db.insert(userSessions).values({
    tokenHash: hashToken(token),
    userId,
    expiresAt
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    ...(remember ? { expires: expiresAt } : {})
  });
}

export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  const session = await getCurrentSessionIdentity();
  return session?.user ?? null;
}

export async function getCurrentSessionIdentity(): Promise<{
  user: AuthenticatedUser;
  sessionKey: string;
} | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const sessionKey = hashToken(token);

  const [record] = await getDatabase()
    .select({
      id: users.id,
      email: users.email,
      username: users.username,
      fullName: users.fullName,
      phoneNumber: users.phoneNumber,
      phoneCountryCode: users.phoneCountryCode,
      phoneVerifiedAt: users.phoneVerifiedAt,
      photoUrl: userProfiles.photoUrl,
      about: userProfiles.about,
      sessionKey: userSessions.tokenHash
    })
    .from(userSessions)
    .innerJoin(users, eq(users.id, userSessions.userId))
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(and(eq(userSessions.tokenHash, sessionKey), gt(userSessions.expiresAt, new Date())))
    .limit(1);

  if (!record) return null;
  const { sessionKey: storedSessionKey, ...user } = record;
  return {
    user: {
      ...user,
      photoUrl: user.photoUrl ? `/api/users/${user.id}/photo` : null,
      about: user.about ?? ""
    },
    sessionKey: storedSessionKey
  };
}

export async function createRealtimeToken(): Promise<string> {
  const current = await getCurrentSessionIdentity();
  if (!current) throw new Error("AUTHENTICATION_REQUIRED");
  const secret = process.env.REALTIME_AUTH_SECRET ?? process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("REALTIME_AUTH_SECRET must contain at least 32 characters.");
  }
  return new SignJWT({ sessionKey: current.sessionKey })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("connectify")
    .setAudience("connectify-realtime")
    .setSubject(current.user.id)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(new TextEncoder().encode(secret));
}

export async function revokeCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    await getDatabase()
      .delete(userSessions)
      .where(eq(userSessions.tokenHash, hashToken(token)));
  }
  cookieStore.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(0)
  });
}
