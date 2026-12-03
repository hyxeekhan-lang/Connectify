import Link from "next/link";
import { ForgotPasswordForm } from "@/components/forgot-password-form";

export const metadata = { title: "Forgot password · Connectify" };

export default function ForgotPasswordPage() {
  return (
    <main className="auth-page">
      <section className="auth-card">
        <Link className="auth-brand" href="/login"><span className="auth-logo">C</span><span>Connectify</span></Link>
        <h1>Reset your password</h1>
        <p className="auth-subtitle">If an account matches that email, we&apos;ll send reset instructions.</p>
        <ForgotPasswordForm />
        <p className="auth-switch"><Link href="/login">Back to sign in</Link></p>
      </section>
    </main>
  );
}
