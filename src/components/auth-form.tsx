"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { GoogleAuthProvider, signInWithPopup, signOut } from "@firebase/auth";
import {
  ArrowRight,
  Eye,
  EyeOff,
  MessageCircle,
  ShieldCheck,
  UsersRound,
  Zap,
} from "lucide-react";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { PhoneNumberField } from "@/components/phone-number-field";
import { isPhoneCountryCode, normalizePhoneNumber } from "@/lib/phone";

type AuthMode = "login" | "register";

export default function AuthForm({
  mode,
  smsVerificationAvailable = false
}: {
  mode: AuthMode;
  smsVerificationAvailable?: boolean;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpStatus, setOtpStatus] = useState("");
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const isRegister = mode === "register";

  async function sendPhoneCode() {
    setError("");
    setOtpStatus("");
    const form = formRef.current;
    if (!form) return;
    const data = new FormData(form);
    const phoneNumber = String(data.get("phoneNumber") ?? "");
    const countryCode = String(data.get("phoneCountryCode") ?? "");
    if (!isPhoneCountryCode(countryCode) || !normalizePhoneNumber(phoneNumber, countryCode)) {
      setError("Enter a valid phone number before requesting a code.");
      return;
    }

    setOtpLoading(true);
    try {
      const response = await fetch("/api/auth/phone/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phoneNumber, countryCode })
      });
      const result = (await response.json()) as { error?: string; sent?: boolean };
      if (!response.ok || !result.sent) {
        setError(result.error || "A verification code could not be sent.");
        return;
      }
      setOtpSent(true);
      setOtpStatus("Verification code sent by SMS.");
    } catch {
      setError("The server could not be reached. The code was not sent.");
    } finally {
      setOtpLoading(false);
    }
  }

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
      if (isRegister) {
        const phoneNumber = String(form.get("phoneNumber") ?? "");
        const countryCode = String(form.get("phoneCountryCode") ?? "");
        if (!isPhoneCountryCode(countryCode) || !normalizePhoneNumber(phoneNumber, countryCode)) {
          setError("Enter a valid phone number.");
          return;
        }
      }
      const body = isRegister
        ? {
            fullName: form.get("fullName"),
            username: form.get("username"),
            email: form.get("email"),
            phoneNumber: form.get("phoneNumber"),
            phoneCountryCode: form.get("phoneCountryCode"),
            ...(otpSent ? { phoneOtpCode: form.get("phoneOtpCode") } : {}),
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
    <main className={`auth-page ${isRegister ? "" : "auth-login-page"}`}>
      <section
        className={`auth-card ${isRegister ? "" : "auth-login-card"}`}
        aria-labelledby="auth-title"
      >
        {!isRegister && (
          <aside className="auth-login-intro">
            <Link className="auth-login-brand" href="/" aria-label="Connectify home">
              <span className="auth-login-logo" aria-hidden="true">
                <MessageCircle />
              </span>
              <span>Connectify</span>
            </Link>
            <h2>
              Welcome <em>back</em>
            </h2>
            <p>Sign in to continue your conversations and stay close to the people who matter.</p>
            <div className="auth-login-illustration" aria-hidden="true">
              <div className="auth-login-phone">
                <div className="auth-login-phone-header">
                  <span className="auth-login-avatar">A</span>
                  <span><b>Alex Morgan</b><small>online now</small></span>
                  <i />
                </div>
                <div className="auth-login-chat-lines">
                  <span>Hey! Are you free later?</span>
                  <span>Absolutely, let&apos;s catch up.</span>
                  <span>Perfect! Talk soon ✨</span>
                </div>
                <div className="auth-login-compose">
                  <span>Write a message…</span>
                  <MessageCircle aria-hidden="true" />
                </div>
              </div>
              <span className="auth-login-float auth-login-float-one"><MessageCircle /></span>
              <span className="auth-login-float auth-login-float-two"><span /></span>
            </div>
            <div className="auth-login-features">
              <span><ShieldCheck aria-hidden="true" />Private chats</span>
              <span><Zap aria-hidden="true" />Instant messages</span>
              <span><UsersRound aria-hidden="true" />Stay connected</span>
            </div>
          </aside>
        )}
        <div className={isRegister ? undefined : "auth-login-content"}>
          {!isRegister && (
            <div className="auth-login-top">
              New to Connectify? <Link href="/signup">Create account <ArrowRight aria-hidden="true" /></Link>
            </div>
          )}
        <Link className="auth-brand" href="/" aria-label="Connectify home">
          <span className="auth-logo" aria-hidden="true">C</span>
          <span>Connectify</span>
        </Link>
        <h1 id="auth-title">{isRegister ? "Create your account" : "Sign in"}</h1>
        <p className="auth-subtitle">
          {isRegister ? "Create a secure account to start connecting." : "Sign in to continue to your conversations."}
        </p>

        <form ref={formRef} className="auth-fields" onSubmit={submit}>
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
              <label className="phone-number-label">
                <span>Phone number</span>
                <PhoneNumberField />
              </label>
              <p className="auth-phone-note" role="status">
                Phone discovery is available only after SMS verification.
              </p>
              {smsVerificationAvailable ? (
                <>
                  <button
                    className="auth-secondary"
                    type="button"
                    onClick={sendPhoneCode}
                    disabled={otpLoading || loading}
                  >
                    {otpLoading ? "Sending code..." : otpSent ? "Resend verification code" : "Send verification code"}
                  </button>
                  {otpSent && (
                    <label>
                      <span>SMS verification code</span>
                      <input name="phoneOtpCode" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{4,10}" maxLength={10} required />
                    </label>
                  )}
                  {otpStatus && <p className="auth-success" role="status">{otpStatus}</p>}
                </>
              ) : (
                <p className="auth-phone-note" role="status">
                  SMS verification is not configured. You can still create an account, but your number will not be discoverable until it is verified.
                </p>
              )}
            </>
          ) : (
            <label>
              <span>Email or username</span>
              <input name="identifier" autoComplete="username" maxLength={320} required />
            </label>
          )}
          <label>
            <span>Password</span>
            <div className={isRegister ? undefined : "auth-password-field"}>
              <input
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete={isRegister ? "new-password" : "current-password"}
                minLength={isRegister ? 10 : 1}
                maxLength={72}
                required
              />
              {!isRegister && (
                <button
                  type="button"
                  className="auth-password-toggle"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                </button>
              )}
            </div>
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
        </div>
      </section>
    </main>
  );
}
