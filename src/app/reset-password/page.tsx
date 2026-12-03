import Link from "next/link";
import { ResetPasswordForm } from "@/components/forgot-password-form";

export const metadata = { title: "Choose a new password · Connectify" };

export default async function ResetPasswordPage({
  searchParams
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <main className="auth-page">
      <section className="auth-card">
        <Link className="auth-brand" href="/login"><span className="auth-logo">C</span><span>Connectify</span></Link>
        <h1>Choose a new password</h1>
        <p className="auth-subtitle">Use a unique password with at least 10 characters.</p>
        {token ? <ResetPasswordForm token={token} /> : <p className="auth-error" role="alert">This reset link is invalid or incomplete.</p>}
        <p className="auth-switch"><Link href="/login">Back to sign in</Link></p>
      </section>
    </main>
  );
}
