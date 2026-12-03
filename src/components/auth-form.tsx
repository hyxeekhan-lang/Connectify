"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { GoogleAuthProvider, signInWithPopup, signOut } from "@firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase/client";

type AuthMode = "login" | "register";

export default function AuthForm({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState("");
  const isRegister = mode === "register";

  async function signInWithGoogle() {
    setError("");
    const auth = getFirebaseAuth();
    if (!auth) {
      setError("Google sign-in is not configured yet.");
      return;
    }

    setGoogleLoading(true);
    try {
      const result = await signInWithPopup(auth, new GoogleAuthProvider());
      const idToken = await result.user.getIdToken();
      await signOut(auth);
      const response = await fetch("/api/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken })
      });
      const responseBody = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(responseBody.error || "Google sign-in failed. Please try again.");
        return;
      }
      router.replace("/");
      router.refresh();
    } catch (caughtError) {
      const code = typeof caughtError === "object" && caughtError !== null && "code" in caughtError
        ? String(caughtError.code)
        : "";
      const googleErrorMessage =
        code === "auth/popup-closed-by-user"
          ? "Google sign-in was cancelled."
          : code === "auth/operation-not-allowed"
            ? "Enable Google sign-in in Firebase Authentication."
            : code === "auth/unauthorized-domain"
              ? "Add this website's domain to Firebase Authentication's authorized domains."
              : code === "auth/popup-blocked"
                ? "Allow pop-ups for this website, then try again."
                : "Google sign-in could not be completed. Please try again.";
      setError(googleErrorMessage);
    } finally {
      setGoogleLoading(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (isRegister && password !== String(form.get("confirmPassword") ?? "")) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const body = isRegister
        ? {
            fullName: form.get("fullName"),
            username: form.get("username"),
            email: form.get("email"),
            phoneNumber: form.get("phoneNumber"),
            password
          }
        : {
            identifier: form.get("identifier"),
            password,
            remember: form.get("remember") === "on"
          };
      const response = await fetch(`/api/auth/${isRegister ? "register" : "login"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(result.error || "Authentication failed. Please try again.");
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setError("The server could not be reached. Check the connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <Link className="auth-brand" href="/" aria-label="Connectify home">
          <span className="auth-logo" aria-hidden="true">C</span>
          <span>Connectify</span>
        </Link>
        <h1 id="auth-title">{isRegister ? "Create your account" : "Welcome back"}</h1>
        <p className="auth-subtitle">
          {isRegister ? "Create a secure account to start connecting." : "Sign in to continue to your conversations."}
        </p>

        <form className="auth-fields" onSubmit={submit}>
          {isRegister ? (
            <>
              <label>
                <span>Full name</span>
                <input name="fullName" autoComplete="name" minLength={2} maxLength={100} required />
              </label>
              <label>
                <span>Username</span>
                <input name="username" autoComplete="username" pattern="[A-Za-z0-9_]{3,32}" minLength={3} maxLength={32} required />
              </label>
              <label>
                <span>Email</span>
                <input name="email" type="email" autoComplete="email" maxLength={320} required />
              </label>
              <label>
                <span>Phone number <small>(optional)</small></span>
                <input name="phoneNumber" type="tel" autoComplete="tel" maxLength={32} />
              </label>
            </>
          ) : (
            <label>
              <span>Email or username</span>
              <input name="identifier" autoComplete="username" maxLength={320} required />
            </label>
          )}
          <label>
            <span>Password</span>
            <input
              name="password"
              type="password"
              autoComplete={isRegister ? "new-password" : "current-password"}
              minLength={isRegister ? 10 : 1}
              maxLength={72}
              required
            />
          </label>
          {isRegister && (
            <label>
              <span>Confirm password</span>
              <input name="confirmPassword" type="password" autoComplete="new-password" minLength={10} maxLength={72} required />
            </label>
          )}
          {!isRegister && (
            <div className="auth-options">
              <label className="auth-checkbox">
                <input type="checkbox" name="remember" />
                <span>Remember this device</span>
              </label>
              <Link href="/forgot-password">Forgot password?</Link>
            </div>
          )}
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="auth-submit" type="submit" disabled={loading || googleLoading}>
            {loading ? "Please wait..." : isRegister ? "Create account" : "Sign in"}
          </button>
        </form>

        <div className="auth-divider"><span>or</span></div>
        <button
          className="auth-google"
          type="button"
          onClick={signInWithGoogle}
          disabled={loading || googleLoading}
        >
          <span className="auth-google-mark" aria-hidden="true">G</span>
          {googleLoading ? "Connecting to Google..." : "Continue with Google"}
        </button>

        <p className="auth-switch">
          {isRegister ? "Already have an account?" : "New to Connectify?"}{" "}
          <Link href={isRegister ? "/login" : "/signup"}>{isRegister ? "Sign in" : "Create account"}</Link>
        </p>
        <p className="auth-security">Your password is protected and never stored in plain text.</p>
      </section>
    </main>
  );
}
