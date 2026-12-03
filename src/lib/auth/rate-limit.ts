import "server-only";

import { createHmac } from "node:crypto";
import { and, count, eq, gt, lt, or } from "drizzle-orm";
import { getDatabase } from "@/lib/db";
import { authAttempts } from "@/lib/db/schema";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

function digest(value: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("AUTH_SECRET must contain at least 32 characters.");
  }
  return createHmac("sha256", secret).update(value).digest("hex");
}

export async function isLoginRateLimited(identifier: string, remoteAddress: string): Promise<boolean> {
  const db = getDatabase();
  const cutoff = new Date(Date.now() - WINDOW_MS);
  const keys = [digest(`identifier:${identifier}`), digest(`address:${remoteAddress}`)];

  await db.delete(authAttempts).where(lt(authAttempts.attemptedAt, new Date(Date.now() - 60 * 60 * 1000)));

  for (const keyHash of keys) {
    const [result] = await db
      .select({ attempts: count() })
      .from(authAttempts)
      .where(and(eq(authAttempts.keyHash, keyHash), gt(authAttempts.attemptedAt, cutoff)));
    if (Number(result?.attempts ?? 0) >= MAX_ATTEMPTS) return true;
  }

  await db.insert(authAttempts).values(keys.map((keyHash) => ({ keyHash })));
  return false;
}

export async function clearLoginAttempts(identifier: string, remoteAddress: string): Promise<void> {
  const keys = [digest(`identifier:${identifier}`), digest(`address:${remoteAddress}`)];
  await getDatabase()
    .delete(authAttempts)
    .where(or(...keys.map((keyHash) => eq(authAttempts.keyHash, keyHash))));
}

export async function isRegistrationRateLimited(
  identifier: string,
  remoteAddress: string
): Promise<boolean> {
  const db = getDatabase();
  const cutoff = new Date(Date.now() - 60 * 60 * 1000);
  const keys = [digest(`signup-identifier:${identifier}`), digest(`signup-address:${remoteAddress}`)];

  await db.delete(authAttempts).where(lt(authAttempts.attemptedAt, cutoff));
  for (const keyHash of keys) {
    const [result] = await db
      .select({ attempts: count() })
      .from(authAttempts)
      .where(and(eq(authAttempts.keyHash, keyHash), gt(authAttempts.attemptedAt, cutoff)));
    if (Number(result?.attempts ?? 0) >= 5) return true;
  }
  await db.insert(authAttempts).values(keys.map((keyHash) => ({ keyHash })));
  return false;
}

export async function isResetRateLimited(identifier: string, remoteAddress: string): Promise<boolean> {
  const db = getDatabase();
  const cutoff = new Date(Date.now() - 60 * 60 * 1000);
  const keys = [digest(`reset-identifier:${identifier}`), digest(`reset-address:${remoteAddress}`)];

  await db.delete(authAttempts).where(lt(authAttempts.attemptedAt, cutoff));
  for (const keyHash of keys) {
    const [result] = await db
      .select({ attempts: count() })
      .from(authAttempts)
      .where(and(eq(authAttempts.keyHash, keyHash), gt(authAttempts.attemptedAt, cutoff)));
    if (Number(result?.attempts ?? 0) >= 5) return true;
  }

  await db.insert(authAttempts).values(keys.map((keyHash) => ({ keyHash })));
  return false;
}

async function isRateLimitedByKeys(
  keys: string[],
  maxAttempts: number,
  windowMs: number
): Promise<boolean> {
  const db = getDatabase();
  const now = Date.now();
  const cutoff = new Date(now - windowMs);
  await db.delete(authAttempts).where(lt(authAttempts.attemptedAt, new Date(now - 60 * 60 * 1000)));

  for (const keyHash of keys) {
    const [result] = await db
      .select({ attempts: count() })
      .from(authAttempts)
      .where(and(eq(authAttempts.keyHash, keyHash), gt(authAttempts.attemptedAt, cutoff)));
    if (Number(result?.attempts ?? 0) >= maxAttempts) return true;
  }

  await db.insert(authAttempts).values(keys.map((keyHash) => ({ keyHash })));
  return false;
}

export async function isPhoneSearchRateLimited(
  userId: string,
  phoneNumber: string,
  remoteAddress: string
): Promise<boolean> {
  return isRateLimitedByKeys(
    [
      digest(`phone-search-user:${userId}`),
      digest(`phone-search-address:${remoteAddress}`),
      digest(`phone-search-number:${phoneNumber}`)
    ],
    8,
    WINDOW_MS
  );
}

export async function isPhoneChatStartRateLimited(
  userId: string,
  phoneNumber: string,
  remoteAddress: string
): Promise<boolean> {
  return isRateLimitedByKeys(
    [
      digest(`phone-chat-start-user:${userId}`),
      digest(`phone-chat-start-address:${remoteAddress}`),
      digest(`phone-chat-start-number:${phoneNumber}`)
    ],
    20,
    WINDOW_MS
  );
}

export async function isPhoneOtpRateLimited(
  phoneNumber: string,
  remoteAddress: string
): Promise<boolean> {
  return isRateLimitedByKeys(
    [
      digest(`phone-otp-number:${phoneNumber}`),
      digest(`phone-otp-address:${remoteAddress}`)
    ],
    3,
    60 * 60 * 1000
  );
}

export async function isPhoneOtpVerificationRateLimited(
  phoneNumber: string,
  userId: string,
  remoteAddress: string
): Promise<boolean> {
  return isRateLimitedByKeys(
    [
      digest(`phone-otp-verify-user:${userId}`),
      digest(`phone-otp-verify-address:${remoteAddress}`),
      digest(`phone-otp-verify-number:${phoneNumber}`)
    ],
    10,
    WINDOW_MS
  );
}
