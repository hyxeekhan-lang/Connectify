import { eq } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { userProfiles, userSettings, users } from "@/lib/db/schema";
import { assertSameOrigin, errorMessage, jsonError } from "@/lib/http";

export const runtime = "nodejs";

const settingsSchema = z.object({
  allowNotifications: z.boolean().optional(),
  messageNotifications: z.boolean().optional(),
  groupNotifications: z.boolean().optional(),
  notificationSound: z.boolean().optional(),
  allowIncomingCalls: z.boolean().optional(),
  theme: z.enum(["light", "dark", "system"]).optional(),
  showLastSeen: z.enum(["everyone", "contacts", "nobody"]).optional(),
  showOnline: z.enum(["everyone", "contacts", "nobody"]).optional(),
  showPhoto: z.enum(["everyone", "contacts", "nobody"]).optional(),
  showAbout: z.enum(["everyone", "contacts", "nobody"]).optional(),
  showPhone: z.enum(["everyone", "contacts", "nobody"]).optional(),
  discoverByPhone: z.boolean().optional(),
  readReceipts: z.boolean().optional()
}).refine((value) => Object.keys(value).length > 0, "Change at least one setting.");

export async function GET(): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const db = getDatabase();
    const [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, user.id)).limit(1);
    const [privacy] = await db.select({
      showLastSeen: userProfiles.showLastSeen,
      showOnline: userProfiles.showOnline,
      showPhoto: userProfiles.showPhoto,
      showAbout: userProfiles.showAbout,
      showPhone: userProfiles.showPhone,
      discoverByPhone: userProfiles.discoverByPhone,
      readReceipts: userProfiles.readReceipts
    }).from(userProfiles).where(eq(userProfiles.userId, user.id)).limit(1);
    return Response.json({ settings, privacy });
  } catch (error) {
    console.error("Settings load failed:", errorMessage(error));
    return jsonError("Settings could not be loaded.", 500);
  }
}

export async function PATCH(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const payload = settingsSchema.safeParse(await request.json());
    if (!payload.success) return jsonError(payload.error.issues[0]?.message || "Settings are invalid.", 400);

    const { allowNotifications, messageNotifications, groupNotifications, notificationSound, allowIncomingCalls, theme,
      showLastSeen, showOnline, showPhoto, showAbout, showPhone, discoverByPhone, readReceipts } = payload.data;
    const db = getDatabase();
    if (discoverByPhone === true) {
      const [account] = await db.select({ phoneVerifiedAt: users.phoneVerifiedAt })
        .from(users).where(eq(users.id, user.id)).limit(1);
      if (!account?.phoneVerifiedAt) {
        return jsonError("Verify your phone number before enabling phone discovery.", 400);
      }
    }
    await db.transaction(async (tx) => {
      const settingsUpdate = { allowNotifications, messageNotifications, groupNotifications, notificationSound, allowIncomingCalls, theme };
      if (Object.values(settingsUpdate).some((value) => value !== undefined)) {
        await tx.insert(userSettings).values({ userId: user.id, ...settingsUpdate })
          .onConflictDoUpdate({ target: userSettings.userId, set: { ...settingsUpdate, updatedAt: new Date() } });
      }

      const privacyUpdate = { showLastSeen, showOnline, showPhoto, showAbout, showPhone, discoverByPhone, readReceipts };
      if (Object.values(privacyUpdate).some((value) => value !== undefined)) {
        await tx.update(userProfiles).set({ ...privacyUpdate, updatedAt: new Date() })
          .where(eq(userProfiles.userId, user.id));
      }
    });
    return GET();
  } catch (error) {
    if (error instanceof Error && error.message.includes("same-origin")) return jsonError(error.message, 403);
    console.error("Settings update failed:", errorMessage(error));
    return jsonError("Settings could not be saved.", 500);
  }
}
