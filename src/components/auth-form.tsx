"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { GoogleAuthProvider, signInWithPopup, signOut } from "@firebase/auth";
import { Eye, EyeOff } from "lucide-react";
import { getFirebaseAuth } from "@/lib/firebase/client";
import styles from "./auth-form.module.css";

type AuthMode = "login" | "register";

function BubbleLogo({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 100 94" aria-hidden="true">
      <path d="M52 2C24 2 4 19 4 42c0 12 6 23 15 30 0 8-4 15-10 20 12 0 22-4 29-11 4 1 9 2 14 2 27 0 47-18 47-41S79 2 52 2z" />
      <circle cx="30" cy="43" r="7" />
      <circle cx="52" cy="43" r="7" />
      <circle cx="74" cy="43" r="7" />
    </svg>
  );
}

export default function AuthForm({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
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
    <main className={styles.page}>
      <div className={styles.card}>
        <section className={styles.hero} aria-label="Connectify messaging">
          <div className={styles.brand}>
            <BubbleLogo className={styles.brandIcon} />
            <span>Connectify <strong>Chat</strong></span>
          </div>
          <h1 className={styles.heroTitle}>
            Connect<br />
            <em>Chat</em> &amp; Share<br />
            Without Limits
          </h1>
          <p className={styles.lead}>A fast, modern place to chat, call, and share.</p>
          <ul className={styles.features}>
            <li>
              <span className={styles.featureIcon}>
                <svg className={styles.filled} viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M13 2 4 14h6l-1 8 10-13h-7z" />
                </svg>
              </span>
              Instant messaging
            </li>
            <li>
              <span className={styles.featureIcon}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5z" />
                  <path d="m8 12 3 3 5-6" />
                </svg>
              </span>
              Private accounts
            </li>
            <li>
              <span className={styles.featureIcon}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="9" cy="8" r="4" />
                  <path d="M2 21c0-7 14-7 14 0zM17 11a3 3 0 1 0 0-6" />
                  <path d="M17 14c3 0 5 2 5 5h-4" />
                </svg>
              </span>
              Connect with friends
            </li>
            <li>
              <span className={styles.featureIcon}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="4" y="3" width="16" height="14" rx="2" />
                  <path d="M2 21h20M9 8h6v5H9z" />
                </svg>
              </span>
              Works on every device
            </li>
          </ul>

          <div className={styles.preview} aria-hidden="true">
            <svg className={styles.heart} viewBox="0 0 24 24">
              <path d="M12 21C-3 11 4-1 12 6c8-7 15 5 0 15z" />
            </svg>
            <div className={styles.phone}>
              <header className={styles.phoneHeader}>
                <span className={styles.phoneAvatar}>
                  <svg viewBox="0 0 24 24">
                    <circle cx="12" cy="8" r="4.5" />
                    <path d="M3 22c0-11 18-11 18 0z" />
                  </svg>
                </span>
                <span>
                  <strong>Friend</strong>
                  <small>online</small>
                </span>
                <i className={styles.onlineDot} />
              </header>
              <div className={styles.chatPreview}>
                <p className={`${styles.message} ${styles.incoming} ${styles.messageOne}`}>Hey! Are you free to chat?</p>
                <p className={`${styles.message} ${styles.outgoing} ${styles.messageTwo}`}>Sure, what&apos;s up?</p>
                <p className={`${styles.message} ${styles.incoming} ${styles.messageThree}`}>I just joined Connectify!</p>
                <p className={`${styles.message} ${styles.outgoing} ${styles.messageFour}`}>Welcome aboard!</p>
                <div className={styles.typing}><i /><i /><i /></div>
              </div>
              <div className={styles.phoneComposer}>
                <span>Type a message</span>
                <b>
                  <svg viewBox="0 0 24 24">
                    <path d="m3 11 18-8-6 18-3-8zM12 13l9-10" />
                  </svg>
                </b>
              </div>
            </div>
          </div>
        </section>

        <section className={styles.auth} aria-labelledby="auth-title">
          <div className={styles.topLink}>
            {isRegister ? "Already have an account?" : "Don't have an account?"}
            <Link href={isRegister ? "/login" : "/signup"}>
              {isRegister ? "Login" : "Sign up"}
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m9 5 7 7-7 7" />
              </svg>
            </Link>
          </div>

          <div className={styles.panel}>
            <BubbleLogo className={styles.logo} />
            <h2 className={styles.panelTitle} id="auth-title">
              Connectify <em>Chat</em>
            </h2>
            <p className={styles.subtitle}>
              {isRegister ? "Create your account to get started" : "Welcome back! Please login to continue"}
            </p>
            <nav className={styles.tabs} aria-label="Account access">
              <Link
                className={`${styles.tab} ${!isRegister ? styles.activeTab : ""}`}
                href="/login"
                aria-current={!isRegister ? "page" : undefined}
              >
                Login
              </Link>
              <Link
                className={`${styles.tab} ${isRegister ? styles.activeTab : ""}`}
                href="/signup"
                aria-current={isRegister ? "page" : undefined}
              >
                Sign Up
              </Link>
            </nav>

            <form ref={formRef} className={styles.form} onSubmit={submit}>
              {isRegister ? (
                <>
                  <label className={styles.fieldLabel}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="12" cy="8" r="4" />
                      <path d="M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7" />
                    </svg>
                    <input
                      name="fullName"
                      autoComplete="name"
                      minLength={2}
                      maxLength={100}
                      placeholder="Full name"
                      aria-label="Full name"
                      required
                    />
                  </label>
                  <label className={styles.fieldLabel}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="12" cy="8" r="4" />
                      <path d="M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7M17 6h4M19 4v4" />
                    </svg>
                    <input
                      name="username"
                      autoComplete="username"
                      pattern="[A-Za-z0-9_]{3,32}"
                      minLength={3}
                      maxLength={32}
                      placeholder="Username"
                      aria-label="Username"
                      required
                    />
                  </label>
                  <label className={styles.fieldLabel}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <rect x="3" y="5" width="18" height="14" rx="2" />
                      <path d="m3 7 9 7 9-7" />
                    </svg>
                    <input
                      name="email"
                      type="email"
                      autoComplete="email"
                      maxLength={320}
                      placeholder="Email address"
                      aria-label="Email address"
                      required
                    />
                  </label>
                </>
              ) : (
                <label className={styles.fieldLabel}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="7.5" r="4" />
                    <path d="M4.5 21v-2a5 5 0 0 1 5-5h5a5 5 0 0 1 5 5v2z" />
                  </svg>
                  <input
                    name="identifier"
                    autoComplete="username"
                    maxLength={320}
                    placeholder="Email address or username"
                    aria-label="Email address or username"
                    required
                  />
                </label>
              )}

              <div className={`${styles.fieldLabel} ${styles.passwordField}`}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="4.5" y="10" width="15" height="11" rx="2" />
                  <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14.5v2" />
                </svg>
                <input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  minLength={isRegister ? 10 : 1}
                  maxLength={72}
                  placeholder="Password"
                  aria-label="Password"
                  required
                />
                {!isRegister && (
                  <button
                    className={styles.eye}
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((visible) => !visible)}
                  >
                    {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                  </button>
                )}
              </div>

              {isRegister && (
                <label className={styles.fieldLabel}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="4.5" y="10" width="15" height="11" rx="2" />
                    <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14.5v2" />
                  </svg>
                  <input
                    name="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    minLength={10}
                    maxLength={72}
                    placeholder="Confirm password"
                    aria-label="Confirm password"
                    required
                  />
                </label>
              )}

              {!isRegister && (
                <div className={styles.options}>
                  <label className={styles.check}>
                    <input type="checkbox" name="remember" defaultChecked />
                    Remember me
                  </label>
                  <Link href="/forgot-password">Forgot password?</Link>
                </div>
              )}
              {error && <p className={styles.error} role="alert">{error}</p>}
              <button className={styles.submit} type="submit" disabled={loading || googleLoading}>
                <svg className={styles.buttonIcon} viewBox="0 0 24 24" aria-hidden="true">
                  {isRegister ? (
                    <>
                      <circle cx="10" cy="8" r="4" />
                      <path d="M2 21c0-4.5 3.5-7 8-7s8 2.5 8 7M19 8v6M16 11h6" />
                    </>
                  ) : (
                    <path d="M14 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M3 12h12m-4-5 5 5-5 5" />
                  )}
                </svg>
                {loading ? "Please wait..." : isRegister ? "Create account" : "Login"}
              </button>
            </form>

            <div className={styles.divider}>OR</div>
            <button
              className={styles.google}
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={loading || googleLoading}
            >
              <svg viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#4285F4" d="M43.6 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11c-.5 2.7-2 5-4.4 6.5v5.3h7.1c4.2-3.9 6.6-9.6 6.6-15.8z" />
                <path fill="#34A853" d="M24 44c5.9 0 10.8-2 14.4-5.3l-7.1-5.3c-2 1.3-4.5 2.1-7.3 2.1-5.6 0-10.4-3.8-12.1-8.8H4.6v5.5C8.2 39.1 15.5 44 24 44z" />
                <path fill="#FBBC05" d="M11.9 26.7A12 12 0 0 1 11.2 24c0-.9.2-1.8.4-2.7v-5.5H4.6A20 20 0 0 0 4 24c0 3.2.8 6.2 2.1 8.9z" />
                <path fill="#EA4335" d="M24 12.5c3.2 0 6 1.1 8.2 3.2l6.1-6.1C34.6 6.1 29.8 4 24 4 15.5 4 8.2 8.9 4.6 15.8l7 5.5c1.7-5 6.5-8.8 12.4-8.8z" />
              </svg>
              {googleLoading ? "Connecting to Google..." : "Continue with Google"}
            </button>
            <p className={styles.switch}>
              {isRegister ? "Already have an account?" : "New to Connectify?"}{" "}
              <Link href={isRegister ? "/login" : "/signup"}>
                {isRegister ? "Login" : "Sign up"}
              </Link>
            </p>
            <p className={styles.note}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 1.5 21 5v6.5c0 5.5-3.8 9.6-9 11-5.2-1.4-9-5.5-9-11V5z" />
                <path d="m7.5 12 3 3 6-6" />
              </svg>
              Your password is protected and never stored in plain text.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
