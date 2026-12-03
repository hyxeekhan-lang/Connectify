import "server-only";

import { and, eq, isNotNull, ne, or } from "drizzle-orm";
import { getDatabase } from "@/lib/db";
import {
  blockedUsers,
  contacts,
  userProfiles,
  users
} from "@/lib/db/schema";

export type PhoneDiscoveryMatch = {
  id: string;
  fullName: string;
  username: string;
  photoUrl: string | null;
  isOnline: boolean;
};

export async function findPhoneDiscoveryMatch(
  currentUserId: string,
  phoneE164: string
): Promise<PhoneDiscoveryMatch | null> {
  const db = getDatabase();
  const [candidate] = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      username: users.username,
      photoUrl: userProfiles.photoUrl,
      showPhoto: userProfiles.showPhoto,
      isOnline: userProfiles.isOnline,
      showOnline: userProfiles.showOnline
    })
    .from(users)
    .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(and(
      eq(users.phoneE164, phoneE164),
      isNotNull(users.phoneVerifiedAt),
      ne(users.id, currentUserId),
      eq(userProfiles.discoverByPhone, true)
    ))
    .limit(1);

  if (!candidate) return null;

  const [block] = await db
    .select({ blockerId: blockedUsers.blockerId })
    .from(blockedUsers)
    .where(or(
      and(eq(blockedUsers.blockerId, currentUserId), eq(blockedUsers.blockedId, candidate.id)),
      and(eq(blockedUsers.blockerId, candidate.id), eq(blockedUsers.blockedId, currentUserId))
    ))
    .limit(1);
  if (block) return null;

  const [contact] = await db
    .select({ ownerId: contacts.ownerId })
    .from(contacts)
    .where(and(eq(contacts.ownerId, candidate.id), eq(contacts.contactId, currentUserId)))
    .limit(1);
  const isContact = Boolean(contact);
  const photoIsVisible =
    candidate.showPhoto === "everyone" ||
    (candidate.showPhoto === "contacts" && isContact);
  const onlineIsVisible =
    candidate.showOnline === "everyone" ||
    (candidate.showOnline === "contacts" && isContact);

  return {
    id: candidate.id,
    fullName: candidate.fullName,
    username: candidate.username,
    photoUrl: photoIsVisible && candidate.photoUrl
      ? `/api/users/${candidate.id}/photo`
      : null,
    isOnline: onlineIsVisible && candidate.isOnline
  };
}
