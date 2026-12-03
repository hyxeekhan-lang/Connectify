import { redirect } from "next/navigation";
import { ProfilePageForm } from "@/components/account-pages";
import { getCurrentUser } from "@/lib/auth/session";
import { isPhoneOtpConfigured } from "@/lib/auth/phone-otp";

export const dynamic = "force-dynamic";
export const metadata = { title: "Profile · Connectify" };

export default async function ProfilePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return <ProfilePageForm profile={user} smsVerificationAvailable={isPhoneOtpConfigured()} />;
}
