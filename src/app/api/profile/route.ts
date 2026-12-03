import { eq } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { userProfiles, users } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, isUniqueConstraintError, jsonError } from "@/lib/http";

export const runtime = "nodejs";

const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  username: z.string().trim().regex(/^[a-zA-Z0-9_]{3,32}$/),
  phoneNumber: z.string().trim().max(32).optional().or(z.literal("")),
  about: z.string().trim().max(256)
});

export async function GET(): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    return Response.json({ user });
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
    await db.transaction(async (tx) => {
      await tx.update(users).set({
        fullName: payload.data.fullName,
        username: payload.data.username.toLowerCase(),
        phoneNumber: payload.data.phoneNumber || null,
        updatedAt: new Date()
      }).where(eq(users.id, user.id));
      await tx.update(userProfiles).set({
        about: payload.data.about,
        updatedAt: new Date()
      }).where(eq(userProfiles.userId, user.id));
    });

    const [updated] = await db.select({
      id: users.id,
      email: users.email,
      username: users.username,
      fullName: users.fullName,
      phoneNumber: users.phoneNumber,
      photoUrl: userProfiles.photoUrl,
      about: userProfiles.about
    }).from(users)
      .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(eq(users.id, user.id))
      .limit(1);
    return Response.json({ user: updated });
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    if (isUniqueConstraintError(error)) return jsonError("That username is already in use.", 409);
    console.error("Profile update failed:", errorMessage(error));
    return jsonError("Profile could not be updated.", 500);
  }
}
