import { redirect } from "next/navigation";
import { SettingsPageForm } from "@/components/account-pages";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { userProfiles, userSettings } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings · Connectify" };

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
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
  const initialSettings = settings
    ? {
        ...settings,
        theme: settings.theme === "light" || settings.theme === "dark" ? settings.theme : "system"
      }
    : {};
  return (
    <SettingsPageForm
      initialSettings={initialSettings}
      initialPrivacy={privacy || {}}
      phoneVerified={Boolean(user.phoneVerifiedAt)}
    />
  );
}
