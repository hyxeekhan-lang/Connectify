import { redirect } from "next/navigation";
import ConnectifyWorkspace from "@/components/connectify-workspace";
import { getCurrentUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <ConnectifyWorkspace
      isAuthenticated
      currentUserId={user.id}
      userName={user.fullName}
    />
  );
}
