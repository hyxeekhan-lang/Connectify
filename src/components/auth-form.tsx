"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { GoogleAuthProvider, signInWithPopup, signOut } from "@firebase/auth";
import { Eye, EyeOff } from "lucide-react";
import { getFirebaseAuth } from "@/lib/firebase/client";

type AuthMode = "login" | "register";

export default function AuthForm({ mode }: {
  mode: AuthMode;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const loginWrapRef = useRef<HTMLDivElement>(null);
  const loginCardRef = useRef<HTMLElement>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const isRegister = mode === "register";

  useEffect(() => {
    if (isRegister) return;
    const card = loginCardRef.current;
    const wrap = loginWrapRef.current;
    if (!card || !wrap) return;

    function fitLoginCard(cardElement: HTMLElement, wrapElement: HTMLDivElement) {
      if (window.innerWidth <= 760) {
        cardElement.style.transform = "";
        wrapElement.style.width = "";
        wrapElement.style.height = "";
        return;
      }

      const scale = Math.min(
        (window.innerWidth - 32) / 1114,
        Math.max(window.innerWidth / 1672, 0.6),
        Math.max((window.innerHeight - 32) / 739, 0.6),
      );
      cardElement.style.transform = `scale(${scale})`;
      wrapElement.style.width = `${1114 * scale}px`;
      wrapElement.style.height = `${739 * scale}px`;
    }

    const resizeLoginCard = () => fitLoginCard(card, wrap);
    resizeLoginCard();
    window.addEventListener("resize", resizeLoginCard);
    return () => window.removeEventListener("resize", resizeLoginCard);
  }, [isRegister]);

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

  if (!isRegister) {
    return (
      <div className="auth-page connectify-exact-login">
        <svg className="bg" viewBox="0 0 1672 941" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="b" x1="0" y1="1" x2="1" y2="0">
              <stop stopColor="#17c687" />
              <stop offset="1" stopColor="#a5ead1" />
            </linearGradient>
          </defs>
          <path d="M0 0H330C300 150 150 250 0 272Z" fill="#d9f5eb" opacity=".7" />
          <path d="M0 430C90 330 210 380 280 300V700C180 620 100 700 0 710Z" fill="#dcf3ec" opacity=".7" />
          <path d="M1430 0H1672V72C1560 70 1500 150 1450 130C1370 110 1420 40 1430 0Z" fill="url(#b)" />
          <path d="M1672 130C1560 180 1500 270 1390 260V600C1500 520 1560 460 1672 450Z" fill="#e3f4f1" opacity=".7" />
          <path d="M0 825C80 770 215 780 220 850Q220 900 190 941H0Z" fill="url(#b)" />
          <g fill="#bfe9da">
            {[68, 87, 106, 125, 144, 163, 182].flatMap((x) =>
              [68, 90, 112, 134, 156].map((y) => (
                <circle key={`${x}-${y}`} cx={x} cy={y} r="3.5" />
              )),
            )}
            {[1553, 1572, 1591, 1610, 1629].flatMap((x) =>
              [744, 766, 788, 810, 832].map((y) => (
                <circle key={`${x}-${y}`} cx={x} cy={y} r="3.5" />
              )),
            )}
          </g>
        </svg>
        <div className="wrap" ref={loginWrapRef}>
          <main className="card" ref={loginCardRef} aria-labelledby="auth-title">
            <svg className="shape" width="1110" height="735" viewBox="0 0 1110 735" aria-hidden="true">
              <defs>
                <linearGradient id="l" x1="0" y1="0" x2="1" y2="1">
                  <stop stopColor="#e4f9f0" />
                  <stop offset="1" stopColor="#c8f6e3" />
                </linearGradient>
              </defs>
              <path d="M0 0H568C540 130 535 230 550 360C562 500 540 640 520 735H0Z" fill="url(#l)" />
              <path d="M0 680C70 710 150 728 270 735H0Z" fill="#0fa874" />
            </svg>
            <section className="left">
              <div className="brand">
                <div className="logo">
                  <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
                    <path d="M31 13.500A12.500 12.500 0 1031 30.500" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" />
                  </svg>
                </div>
                Connectify
              </div>
              <h1>Welcome <em>Back</em></h1>
              <p className="lead">Sign in to continue your conversations, <br />connect with friends and more.</p>
            </section>
            <svg className="art" viewBox="0 0 520 280" role="img" aria-label="Chat app illustration">
              <defs>
                <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
                  <stop stopColor="#2ad99a" />
                  <stop offset="1" stopColor="#079264" />
                </linearGradient>
                <linearGradient id="f" x1="0" y1="0" x2="0" y2="1">
                  <stop offset=".72" stopColor="#fff" />
                  <stop offset="1" stopColor="#000" />
                </linearGradient>
                <mask id="m">
                  <rect width="520" height="280" fill="url(#f)" />
                </mask>
              </defs>
              <path d="M45 125C75 85 120 130 190 190S370 170 400 220C330 285 120 285 75 220C40 185 25 150 45 125Z" fill="#a9edd2" opacity=".55" />
              <g mask="url(#m)">
                <g transform="translate(103 33) rotate(-12)">
                  <rect x="-6" y="3" width="172" height="330" rx="28" fill="#17463d" />
                  <rect width="168" height="330" rx="26" fill="#244f49" />
                  <rect x="6" y="6" width="156" height="320" rx="21" fill="#fbfefd" />
                  <path d="M48 6h72v8q0 9-10 9H58q-10 0-10-9z" fill="#244f49" />
                  <rect x="70" y="11" width="28" height="4" rx="2" fill="#0d2723" />
                  <text x="19" y="35" fontSize="15" fontWeight="800" fill="#12493d">C∞</text>
                  {([
                    ["a0", "68", "#f0c7a4", "#3b2a22", 58, 82],
                    ["a1", "110", "#e3b08a", "#201a18", 64, 79],
                    ["a2", "152", "#c99372", "#2b1d18", 70, 76],
                    ["a3", "194", "#eabb9b", "#4a2c20", 76, 73],
                  ] as const).map(([clipId, y, skin, hair, width, secondWidth]) => (
                    <g key={clipId} transform={`translate(34 ${y})`}>
                      <clipPath id={clipId}><circle r="15" /></clipPath>
                      <circle r="15" fill="#dbe7e4" />
                      <g clipPath={`url(#${clipId})`}>
                        <ellipse cy="17" rx="13" ry="10" fill="#35695a" />
                        <circle cy="-1" r="7.5" fill={skin} />
                        <path d="M-8-1Q-9-12 0-11Q10-11 8 1Q5-6-8-1" fill={hair} />
                      </g>
                      <rect x="25" y="-10" width={width} height="7" rx="3.5" fill="#cfdcda" />
                      <rect x="25" y="3" width={secondWidth} height="6" rx="3" fill="#e1eae9" />
                      <circle cx="116" cy="-4" r="4" fill="#2fd397" />
                    </g>
                  ))}
                </g>
              </g>
              <g className="float">
                <path d="M236 70q0-16 17-18l46-6q18-1 21 15l5 27q1 17-17 20l-35 5-20 18 2-17q-13-1-15-15z" fill="url(#g)" />
                <g fill="#fff">
                  <circle cx="258" cy="83" r="7" />
                  <circle cx="278" cy="81" r="7" />
                  <circle cx="298" cy="79" r="7" />
                </g>
              </g>
              <path d="M388 74C350 100 400 115 387 150S345 185 322 195C295 207 300 165 332 161S375 195 335 205" fill="none" stroke="#62cfa8" strokeWidth="2" strokeDasharray="7 6" />
              <g className="float f2">
                <path d="M359 36L443 12 414 78 395 55z" fill="url(#g)" />
                <path d="M395 55L443 12 392 74z" fill="#08794f" />
              </g>
            </svg>
            <ul className="feat">
              <li>
                <svg width="34" height="34" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="currentColor" d="M12 1.5l9 3.500v6.500c0 5.500-3.800 9.600-9 11-5.200-1.400-9-5.500-9-11V5z" />
                  <path d="M7.500 12l3 3 6-6" fill="none" stroke="#fff" strokeWidth="2.4" />
                </svg>
                <span>Secure<br />&amp; Private</span>
              </li>
              <li>
                <svg width="34" height="34" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M14 1L4 14h7l-1 9 10-13h-7z" />
                </svg>
                <span>Fast<br />Messaging</span>
              </li>
              <li>
                <svg width="42" height="34" viewBox="0 0 30 24" fill="currentColor" aria-hidden="true">
                  <circle cx="15" cy="7" r="4.500" />
                  <circle cx="5.500" cy="9" r="3" />
                  <circle cx="24.500" cy="9" r="3" />
                  <path d="M7.500 22v-3c0-8 15-8 15 0v3zM0 20v-2c0-4 3.500-6 7-4.500-1.500 1.500-2 3.500-2 6.500zM30 20v-2c0-4-3.500-6-7-4.500 1.500 1.500 2 3.500 2 6.500z" />
                </svg>
                <span>Stay<br />Connected</span>
              </li>
            </ul>
            <section className="right">
              <div className="top">
                Don&apos;t have an account?{" "}
                <Link href="/signup">
                  Sign up
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M9 5l7 7-7 7" />
                  </svg>
                </Link>
              </div>
              <h2 id="auth-title">Sign In</h2>
              <p className="sub">Enter your details to access your account</p>
              <form ref={formRef} id="form" onSubmit={submit}>
                <label className="t" htmlFor="user">
                  <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M4 4h16a2 2 0 012 2v.4l-10 6.2L2 6.4V6a2 2 0 012-2zm18 4.8V18a2 2 0 01-2 2H4a2 2 0 01-2-2V8.8l10 6.2z" />
                  </svg>
                  Email or Username
                </label>
                <div className="field">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="7.5" r="4" />
                    <path d="M4.5 21v-2a5 5 0 015-5h5a5 5 0 015 5v2z" />
                  </svg>
                  <input id="user" name="identifier" autoComplete="username" placeholder="Enter email or username" required />
                </div>
                <label className="t p" htmlFor="pass">
                  <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M7 9V7a5 5 0 0110 0v2h1a2 2 0 012 2v9a2 2 0 01-2 2H6a2 2 0 01-2-2v-9a2 2 0 012-2zm2 0h6V7a3 3 0 00-6 0z" />
                  </svg>
                  Password
                </label>
                <div className="field">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="4.5" y="10" width="15" height="11" rx="2" />
                    <path d="M8 10V7a4 4 0 018 0v3M12 14.5v2" />
                  </svg>
                  <input id="pass" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Enter password" required />
                  <button
                    type="button"
                    className="eye"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((visible) => !visible)}
                  >
                    {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                  </button>
                </div>
                {error && <p className="login-error" role="alert">{error}</p>}
                <div className="row">
                  <label className="check">
                    <input type="checkbox" name="remember" defaultChecked />
                    Remember this device
                  </label>
                  <Link href="/forgot-password">Forgot password?</Link>
                </div>
                <button className="btn main" type="submit" disabled={loading || googleLoading}>
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M14 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M3 12h12M11 7l5 5-5 5" />
                  </svg>
                  <span>{loading ? "Signing in..." : "Sign In"}</span>
                </button>
              </form>
              <div className="or">OR</div>
              <button className="btn alt" type="button" onClick={() => void signInWithGoogle()} disabled={loading || googleLoading}>
                <svg width="25" height="25" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#4285F4" d="M43.6 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11c-.5 2.7-2 5-4.4 6.5v5.3h7.1c4.2-3.9 6.6-9.6 6.6-15.8z" />
                  <path fill="#34A853" d="M24 44c5.9 0 10.8-2 14.4-5.3l-7.1-5.3c-2 1.3-4.5 2.1-7.3 2.1-5.6 0-10.4-3.8-12.1-8.8H4.6v5.5C8.2 39.1 15.5 44 24 44z" />
                  <path fill="#FBBC05" d="M11.9 26.7A12 12 0 0111.2 24c0-.9.2-1.8.4-2.7v-5.5H4.6A20 20 0 004 24c0 3.2.8 6.2 2.1 8.9z" />
                  <path fill="#EA4335" d="M24 12.5c3.2 0 6 1.1 8.2 3.2l6.1-6.1C34.6 6.1 29.8 4 24 4 15.5 4 8.2 8.9 4.6 15.8l7 5.5c1.7-5 6.5-8.8 12.4-8.8z" />
                </svg>
                {googleLoading ? "Connecting to Google..." : "Continue with Google"}
              </button>
              <p className="note">
                <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="currentColor" d="M12 1.5l9 3.500v6.500c0 5.500-3.800 9.600-9 11-5.200-1.400-9-5.500-9-11V5z" />
                  <path d="M7.500 12l3 3 6-6" fill="none" stroke="#fff" strokeWidth="2.4" />
                </svg>
                Your password is protected and never stored in plain text.
              </p>
            </section>
          </main>
        </div>
      </div>
    );
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <Link className="auth-brand" href="/" aria-label="Connectify home">
          <span className="auth-logo" aria-hidden="true">
            <svg viewBox="0 0 44 44">
              <path d="M31 13.5a12.5 12.5 0 1 0 0 17" />
            </svg>
          </span>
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
      </section>
    </main>
  );
}
