import { eq } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { userProfiles, users } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, isUniqueConstraintError, jsonError } from "@/lib/http";
import { isPhoneCountryCode, normalizePhoneNumber } from "@/lib/phone";
import { isPhoneOtpConfigured } from "@/lib/auth/phone-otp";

export const runtime = "nodejs";

const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  username: z.string().trim().regex(/^[a-zA-Z0-9_]{3,32}$/),
  phoneNumber: z.string().trim().max(64).optional().or(z.literal("")),
  phoneCountryCode: z.string().trim().length(2).refine(isPhoneCountryCode).optional(),
  about: z.string().trim().max(256)
});

export async function GET(): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    return Response.json({ user, phoneOtpConfigured: isPhoneOtpConfigured() });
  } catch (error) {
    console.error("Profile load failed:", errorMessage(error));
    return jsonError("Profile could not be loaded.", 500);
  }
}

export async function PUT(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const payload = profileSchema.safeParse(await request.json());
    if (!payload.success) return jsonError(payload.error.issues[0]?.message || "Profile details are invalid.", 400);

    const db = getDatabase();
    const [existing] = await db.select({
      phoneE164: users.phoneE164,
      phoneCountryCode: users.phoneCountryCode
    }).from(users).where(eq(users.id, user.id)).limit(1);
    if (!existing) return jsonError("Profile could not be found.", 404);

    const phoneNumber = payload.data.phoneNumber;
    let phoneUpdate: {
      phoneNumber?: string | null;
      phoneE164?: string | null;
      phoneCountryCode?: string | null;
      phoneVerifiedAt?: Date | null;
    } = {};
    let disablePhoneDiscovery = false;
    if (phoneNumber !== undefined) {
      if (!phoneNumber) {
        phoneUpdate = {
          phoneNumber: null,
          phoneE164: null,
          phoneCountryCode: null,
          phoneVerifiedAt: null
        };
        disablePhoneDiscovery = true;
      } else {
        const selectedCountry = payload.data.phoneCountryCode ?? existing.phoneCountryCode;
        if (!selectedCountry) return jsonError("Choose the phone number's country.", 400);
        const phone = normalizePhoneNumber(phoneNumber, selectedCountry);
        if (!phone) return jsonError("Enter a valid phone number.", 400);
        phoneUpdate = {
          phoneNumber: phone.e164,
          phoneE164: phone.e164,
          phoneCountryCode: phone.countryCode
        };
        if (phone.e164 !== existing.phoneE164) {
          phoneUpdate.phoneVerifiedAt = null;
          disablePhoneDiscovery = true;
        }
      }
    }

    await db.transaction(async (tx) => {
      await tx.update(users).set({
        fullName: payload.data.fullName,
        username: payload.data.username.toLowerCase(),
        ...phoneUpdate,
        updatedAt: new Date()
      }).where(eq(users.id, user.id));
      await tx.update(userProfiles).set({
        about: payload.data.about,
        ...(disablePhoneDiscovery ? { discoverByPhone: false } : {}),
        updatedAt: new Date()
      }).where(eq(userProfiles.userId, user.id));
    });

    const [updated] = await db.select({
      id: users.id,
      email: users.email,
      username: users.username,
      fullName: users.fullName,
      phoneNumber: users.phoneNumber,
      phoneCountryCode: users.phoneCountryCode,
      phoneVerifiedAt: users.phoneVerifiedAt,
      photoUrl: userProfiles.photoUrl,
      about: userProfiles.about
    }).from(users)
      .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(eq(users.id, user.id))
      .limit(1);
    return Response.json({ user: updated, phoneOtpConfigured: isPhoneOtpConfigured() });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    if (isUniqueConstraintError(error)) {
      return jsonError("That username or phone number is already in use.", 409);
    }
    console.error("Profile update failed:", errorMessage(error));
    return jsonError("Profile could not be updated.", 500);
  }
}
