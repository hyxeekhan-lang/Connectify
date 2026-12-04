import { redirect } from "next/navigation";
import { ProfilePageForm } from "@/components/account-pages";
import { getCurrentUser } from "@/lib/auth/session";
import { isPhoneOtpConfigured } from "@/lib/auth/phone-otp";
import { getDatabase } from "@/lib/db";
import { userSettings } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Profile · Connectify" };

export default async function ProfilePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const db = getDatabase();
  const [settings] = await db.select({ theme: userSettings.theme })
    .from(userSettings)
    .where(eq(userSettings.userId, user.id))
    .limit(1);
  const theme = settings?.theme === "light" || settings?.theme === "dark"
    ? settings.theme
    : "system";
  return (
    <ProfilePageForm
      profile={user}
      smsVerificationAvailable={isPhoneOtpConfigured()}
      theme={theme}
    />
  );
}
