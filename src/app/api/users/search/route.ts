import { and, eq, ilike, ne, or } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { blockedUsers, contacts, userProfiles, users } from "@/lib/db/schema";
import { errorMessage, jsonError } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required.", 401);
    const parsed = z.string().trim().min(2).max(320).safeParse(new URL(request.url).searchParams.get("q") || "");
    if (!parsed.success) return jsonError("Enter at least 2 characters to search.", 400);
    const term = `%${parsed.data.replace(/[\\%_]/g, "\\$&")}%`;

    const db = getDatabase();
    const blocks = db
      .select({ blockerId: blockedUsers.blockerId, blockedId: blockedUsers.blockedId })
      .from(blockedUsers)
      .where(or(eq(blockedUsers.blockerId, user.id), eq(blockedUsers.blockedId, user.id)));
    const usersFound = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        username: users.username,
        photoUrl: userProfiles.photoUrl,
        about: userProfiles.about,
        isOnline: userProfiles.isOnline,
        showPhoto: userProfiles.showPhoto,
        showAbout: userProfiles.showAbout,
        showOnline: userProfiles.showOnline
      })
      .from(users)
      .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(and(
        ne(users.id, user.id),
        or(
          ilike(users.fullName, term),
          ilike(users.username, term),
          eq(users.email, parsed.data.toLowerCase())
        )
      ))
      .limit(20);
    const excluded = new Set((await blocks).map((entry) =>
      entry.blockerId === user.id ? entry.blockedId : entry.blockerId
    ));
    const contactOwners = await db.select({ ownerId: contacts.ownerId }).from(contacts)
      .where(eq(contacts.contactId, user.id));
    const contactOwnerIds = new Set(contactOwners.map((entry) => entry.ownerId));
    return Response.json({
      users: usersFound.filter((candidate) => !excluded.has(candidate.id)).map((candidate) => {
        const isContact = contactOwnerIds.has(candidate.id);
        return {
          id: candidate.id,
          fullName: candidate.fullName,
          username: candidate.username,
          photoUrl: candidate.showPhoto === "everyone" || (candidate.showPhoto === "contacts" && isContact)
            ? candidate.photoUrl ? `/api/users/${candidate.id}/photo` : null
            : null,
          about: candidate.showAbout === "everyone" || (candidate.showAbout === "contacts" && isContact)
            ? candidate.about
            : "",
          isOnline: candidate.showOnline === "everyone" || (candidate.showOnline === "contacts" && isContact)
            ? candidate.isOnline
            : false
        };
      })
    });
  } catch (error) {
    console.error("User search failed:", errorMessage(error));
    return jsonError(
      error instanceof Error && error.message.includes("DATABASE_URL")
        ? error.message
        : "Users could not be searched.",
      error instanceof Error && error.message.includes("DATABASE_URL") ? 503 : 500
    );
  }
}
