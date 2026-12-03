"use client";

import { useState, type FormEvent } from "react";

export function ForgotPasswordForm() {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");
    setLoading(true);
    const email = String(new FormData(event.currentTarget).get("email") ?? "");
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email })
      });
      const result = (await response.json()) as { error?: string; message?: string };
      if (!response.ok) {
        setError(result.error || "Password reset could not be requested.");
      } else {
        setMessage(result.message || "If the account exists, reset instructions will be sent.");
      }
    } catch {
      setError("The server could not be reached. Try again later.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form className="auth-fields" onSubmit={submit}>
      <label>
        <span>Email address</span>
        <input name="email" type="email" autoComplete="email" maxLength={320} required />
      </label>
      {message && <p className="auth-success" role="status">{message}</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="auth-submit" type="submit" disabled={loading}>
        {loading ? "Sending..." : "Send reset instructions"}
      </button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password !== String(form.get("confirmPassword") ?? "")) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password })
      });
      const result = (await response.json()) as { error?: string; message?: string };
      if (!response.ok) {
        setError(result.error || "Password could not be reset.");
      } else {
        setMessage(result.message || "Password changed. You can now sign in.");
      }
    } catch {
      setError("The server could not be reached. Try again later.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form className="auth-fields" onSubmit={submit}>
      <label>
        <span>New password</span>
        <input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={72} required />
      </label>
      <label>
        <span>Confirm new password</span>
        <input name="confirmPassword" type="password" autoComplete="new-password" minLength={10} maxLength={72} required />
      </label>
      {message && <p className="auth-success" role="status">{message}</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="auth-submit" type="submit" disabled={loading}>
        {loading ? "Updating..." : "Reset password"}
      </button>
    </form>
  );
}
