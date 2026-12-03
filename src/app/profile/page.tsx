import { redirect } from "next/navigation";
import { ProfilePageForm } from "@/components/account-pages";
import { getCurrentUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Profile · Connectify" };

export default async function ProfilePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return <ProfilePageForm profile={user} />;
}
