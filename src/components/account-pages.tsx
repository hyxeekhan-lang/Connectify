"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { PhoneNumberField } from "@/components/phone-number-field";

type ProfileData = {
  id: string;
  fullName: string;
  username: string;
  email: string;
  phoneNumber: string | null;
  phoneCountryCode: string | null;
  phoneVerifiedAt: string | Date | null;
  about: string;
  photoUrl: string | null;
};

type SettingsData = {
  allowNotifications: boolean;
  messageNotifications: boolean;
  groupNotifications: boolean;
  notificationSound: boolean;
  allowIncomingCalls: boolean;
  theme: "light" | "dark" | "system";
  showLastSeen: "everyone" | "contacts" | "nobody";
  showOnline: "everyone" | "contacts" | "nobody";
  showPhoto: "everyone" | "contacts" | "nobody";
  showAbout: "everyone" | "contacts" | "nobody";
  showPhone: "everyone" | "contacts" | "nobody";
  discoverByPhone: boolean;
  readReceipts: boolean;
};

type ApiResult = {
  error?: string;
  user?: ProfileData;
  settings?: Partial<SettingsData>;
  privacy?: Partial<SettingsData>;
};

export function ProfilePageForm({
  profile,
  smsVerificationAvailable,
  theme
}: {
  profile: ProfileData;
  smsVerificationAvailable: boolean;
  theme: SettingsData["theme"];
}) {
  const [loading, setLoading] = useState(false);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [verificationLoading, setVerificationLoading] = useState(false);
  const [verificationCode, setVerificationCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(Boolean(profile.phoneVerifiedAt));
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [photoUrl, setPhotoUrl] = useState(profile.photoUrl);
  const photoInput = useRef<HTMLInputElement>(null);

  async function sendPhoneCode() {
    setVerificationLoading(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/profile/phone/send-otp", { method: "POST" });
      const result = (await response.json()) as ApiResult & { sent?: boolean };
      if (!response.ok || !result.sent) {
        setError(result.error || "A verification code could not be sent.");
        return;
      }
      setCodeSent(true);
      setSuccess("Verification code sent by SMS.");
    } catch {
      setError("The server could not be reached. The code was not sent.");
    } finally {
      setVerificationLoading(false);
    }
  }

  async function verifyPhoneCode() {
    setVerificationLoading(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/profile/phone/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: verificationCode })
      });
      const result = (await response.json()) as ApiResult & { verified?: boolean };
      if (!response.ok || !result.verified) {
        setError(result.error || "Phone number could not be verified.");
        return;
      }
      setPhoneVerified(true);
      setCodeSent(false);
      setVerificationCode("");
      setSuccess("Phone number verified. You can now enable phone discovery in Privacy settings.");
    } catch {
      setError("The server could not be reached. Phone number was not verified.");
    } finally {
      setVerificationLoading(false);
    }
  }

  async function uploadPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError("Profile photo must be smaller than 10 MB.");
      return;
    }

    setPhotoLoading(true);
    setError("");
    setSuccess("");
    try {
      const signatureResponse = await fetch("/api/uploads/signature", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mimeType: file.type, sizeBytes: file.size, fileName: file.name })
      });
      const signature = (await signatureResponse.json()) as {
        error?: string; cloudName?: string; apiKey?: string; timestamp?: number;
        folder?: string; publicId?: string; type?: string; signature?: string; uploadUrl?: string;
        allowedFormats?: string;
      };
      if (!signatureResponse.ok || !signature.uploadUrl || !signature.publicId) {
        setError(signature.error || "Photo upload could not be prepared.");
        return;
      }

      const body = new FormData();
      body.append("file", file);
      body.append("api_key", signature.apiKey || "");
      body.append("timestamp", String(signature.timestamp));
      body.append("folder", signature.folder || "");
      body.append("public_id", signature.publicId.split("/").pop() || "");
      body.append("type", signature.type || "authenticated");
      body.append("allowed_formats", signature.allowedFormats || "");
      body.append("context", `owner_id=${profile.id}`);
      body.append("signature", signature.signature || "");
      const uploadResponse = await fetch(signature.uploadUrl, { method: "POST", body });
      const uploaded = (await uploadResponse.json()) as { public_id?: string; error?: { message?: string } };
      if (!uploadResponse.ok || !uploaded.public_id) {
        setError(uploaded.error?.message || "Photo upload failed.");
        return;
      }

      const saveResponse = await fetch("/api/profile/photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publicId: uploaded.public_id,
          fileName: file.name,
          mimeType: file.type,
          sizeBytes: file.size
        })
      });
      const saved = (await saveResponse.json()) as { photoUrl?: string; error?: string };
      if (!saveResponse.ok || !saved.photoUrl) {
        setError(saved.error || "Photo could not be saved to your profile.");
        return;
      }
      setPhotoUrl(saved.photoUrl);
      setSuccess("Profile photo updated.");
    } catch {
      setError("Photo upload could not be completed. Check your connection and storage settings.");
    } finally {
      setPhotoLoading(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setSuccess("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: form.get("fullName"),
          username: form.get("username"),
          phoneNumber: form.get("phoneNumber"),
          phoneCountryCode: form.get("phoneCountryCode"),
          about: form.get("about")
        })
      });
      const result = (await response.json()) as ApiResult;
      if (!response.ok) {
        setError(result.error || "Profile could not be saved.");
        return;
      }
      if (result.user) setPhoneVerified(Boolean(result.user.phoneVerifiedAt));
      setSuccess("Profile saved.");
    } catch {
      setError("The server could not be reached. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="account-page" data-theme={theme}>
      <header className="account-page-header">
        <Link href="/" aria-label="Back to chats">←</Link>
        <h1>Your profile</h1>
      </header>
      <section className="account-panel">
        <div className="profile-summary">
          <span className="profile-avatar">
            {photoUrl ? <img src={photoUrl} alt="" /> : profile.fullName.slice(0, 1).toUpperCase()}
          </span>
          <div>
            <strong>{profile.fullName}</strong><span>@{profile.username}</span>
            <input ref={photoInput} className="photo-upload-input" type="file" accept="image/avif,image/gif,image/jpeg,image/png,image/webp" onChange={uploadPhoto} />
            <button type="button" className="photo-upload-button" disabled={photoLoading} onClick={() => photoInput.current?.click()}>
              {photoLoading ? "Uploading..." : "Change profile photo"}
            </button>
          </div>
        </div>
        <form className="account-form" onSubmit={submit}>
          <label><span>Full name</span><input name="fullName" defaultValue={profile.fullName} minLength={2} maxLength={100} required /></label>
          <label><span>Username</span><input name="username" defaultValue={profile.username} pattern="[A-Za-z0-9_]{3,32}" minLength={3} maxLength={32} required /></label>
          <label><span>Email</span><input value={profile.email} readOnly aria-readonly="true" /></label>
          <label className="phone-number-label">
            <span>Phone number</span>
            <PhoneNumberField
              defaultPhoneNumber={profile.phoneNumber || ""}
              defaultCountryCode={profile.phoneCountryCode || "PK"}
            />
          </label>
          <div className="phone-verification">
            <p className={phoneVerified ? "auth-success" : "auth-phone-note"} role="status">
              {phoneVerified
                ? "Phone number verified."
                : smsVerificationAvailable
                  ? "Verify your number by SMS before enabling phone discovery."
                  : "SMS verification is not configured; phone discovery is unavailable."}
            </p>
            {!phoneVerified && smsVerificationAvailable && (
              <>
                <button className="auth-secondary" type="button" onClick={sendPhoneCode} disabled={verificationLoading}>
                  {verificationLoading ? "Sending code..." : codeSent ? "Resend verification code" : "Send verification code"}
                </button>
                {codeSent && (
                  <div className="phone-code-entry">
                    <label>
                      <span>SMS verification code</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]{4,10}"
                        maxLength={10}
                        value={verificationCode}
                        onChange={(event) => setVerificationCode(event.target.value)}
                      />
                    </label>
                    <button className="auth-submit" type="button" onClick={verifyPhoneCode} disabled={verificationLoading || !verificationCode}>
                      {verificationLoading ? "Verifying..." : "Verify phone"}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
          <label><span>About</span><textarea name="about" defaultValue={profile.about} maxLength={256} rows={3} /></label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          {success && <p className="auth-success" role="status">{success}</p>}
          <div className="account-actions">
            <Link className="account-secondary" href="/">Cancel</Link>
            <button className="auth-submit" type="submit" disabled={loading}>{loading ? "Saving..." : "Save profile"}</button>
          </div>
        </form>
      </section>
    </main>
  );
}

const defaultSettings: SettingsData = {
  allowNotifications: true,
  messageNotifications: true,
  groupNotifications: true,
  notificationSound: true,
  allowIncomingCalls: true,
  theme: "system",
  showLastSeen: "contacts",
  showOnline: "everyone",
  showPhoto: "everyone",
  showAbout: "everyone",
  showPhone: "contacts",
  discoverByPhone: false,
  readReceipts: true
};

function decodeApplicationServerKey(key: string): ArrayBuffer {
  const base64 = key.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  const decoded = window.atob(padded);
  const bytes = new Uint8Array(decoded.length);
  for (let index = 0; index < decoded.length; index += 1) {
    bytes[index] = decoded.charCodeAt(index);
  }
  return bytes.buffer;
}

export function SettingsPageForm({
  initialSettings,
  initialPrivacy,
  phoneVerified
}: {
  initialSettings: Partial<SettingsData>;
  initialPrivacy: Partial<SettingsData>;
  phoneVerified: boolean;
}) {
  const [settings, setSettings] = useState<SettingsData>({
    ...defaultSettings,
    ...initialSettings,
    ...initialPrivacy
  });
  const [error, setError] = useState("");
  const [savingKey, setSavingKey] = useState("");
  const [browserNotificationPermission, setBrowserNotificationPermission] = useState<
    NotificationPermission | "unsupported"
  >("default");
  const [browserNotificationMessage, setBrowserNotificationMessage] = useState("");
  const [backgroundNotificationsEnabled, setBackgroundNotificationsEnabled] = useState(false);
  const [backgroundNotificationsBusy, setBackgroundNotificationsBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const permissionFrame = window.requestAnimationFrame(() => {
      setBrowserNotificationPermission(
        "Notification" in window &&
        "serviceWorker" in navigator &&
        "PushManager" in window
          ? Notification.permission
          : "unsupported"
      );
    });
    if (
      !("Notification" in window) ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window)
    ) {
      return () => {
        window.cancelAnimationFrame(permissionFrame);
        controller.abort();
      };
    }
    void (async () => {
      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (!subscription || controller.signal.aborted) return;
        const response = await fetch(
          `/api/push/subscriptions?endpoint=${encodeURIComponent(subscription.endpoint)}`,
          { credentials: "same-origin", signal: controller.signal }
        );
        if (!response.ok) throw new Error("Background notification status could not be loaded.");
        const result = await response.json() as { subscribed?: boolean };
        if (!controller.signal.aborted) {
          setBackgroundNotificationsEnabled(result.subscribed === true);
        }
      } catch (subscriptionError) {
        if (controller.signal.aborted) return;
        console.error("Background notification status could not be loaded:", subscriptionError);
        setBrowserNotificationMessage("Background notification status could not be checked.");
      }
    })();
    return () => {
      controller.abort();
      window.cancelAnimationFrame(permissionFrame);
    };
  }, []);

  async function updateSetting<Key extends keyof SettingsData>(
    key: Key,
    value: SettingsData[Key]
  ): Promise<boolean> {
    setSettings((current) => ({ ...current, [key]: value }));
    setError("");
    setSavingKey(key);
    try {
      const response = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: value })
      });
      const result = (await response.json()) as ApiResult;
      if (!response.ok) {
        setSettings((current) => ({ ...current, [key]: settings[key] }));
        setError(result.error || "Setting could not be saved.");
        return false;
      }
      return true;
    } catch {
      setSettings((current) => ({ ...current, [key]: settings[key] }));
      setError("The server could not be reached. Setting was not saved.");
      return false;
    } finally {
      setSavingKey("");
    }
  }

  async function toggleBackgroundNotifications() {
    setError("");
    setBrowserNotificationMessage("");
    if (
      !("Notification" in window) ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window)
    ) {
      setBrowserNotificationPermission("unsupported");
      setBrowserNotificationMessage("This browser does not support background push notifications.");
      return;
    }
    setBackgroundNotificationsBusy(true);
    try {
      if (backgroundNotificationsEnabled) {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
          setBackgroundNotificationsEnabled(false);
          setBrowserNotificationMessage("This device no longer has a push subscription. Enable alerts again.");
          return;
        }
        const response = await fetch("/api/push/subscriptions", {
          method: "DELETE",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint })
        });
        const result = await response.json() as ApiResult;
        if (!response.ok) throw new Error(result.error || "Background alerts could not be disabled.");
        setBackgroundNotificationsEnabled(false);
        await subscription.unsubscribe();
        setBrowserNotificationMessage("Background alerts are off for this device.");
        return;
      }

      if (Notification.permission === "denied") {
        setBrowserNotificationPermission("denied");
        setBrowserNotificationMessage("Notifications are blocked by your browser. Allow them in this site's browser settings.");
        return;
      }

      const configResponse = await fetch("/api/push/config", { credentials: "same-origin" });
      if (!configResponse.ok) throw new Error("Push notification configuration could not be loaded.");
      const config = await configResponse.json() as {
        enabled?: boolean;
        publicKey?: string | null;
      };
      if (!config.enabled || !config.publicKey) {
        setBrowserNotificationMessage("Background push is not configured on the server yet. Contact the Connectify administrator.");
        return;
      }

      const permission = Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();
      setBrowserNotificationPermission(permission);
      if (permission !== "granted") {
        setBrowserNotificationMessage("Allow notifications in the browser prompt to receive background alerts.");
        return;
      }
      if (!settings.allowNotifications) {
        const enabled = await updateSetting("allowNotifications", true);
        if (!enabled) return;
      }
      await navigator.serviceWorker.register("/sw.js");
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      let createdSubscription = false;
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeApplicationServerKey(config.publicKey)
        });
        createdSubscription = true;
      }
      const response = await fetch("/api/push/subscriptions", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription)
      });
      const result = await response.json() as ApiResult;
      if (!response.ok) {
        if (createdSubscription) await subscription.unsubscribe();
        throw new Error(result.error || "Background notifications could not be enabled.");
      }
      setBackgroundNotificationsEnabled(true);
      setBrowserNotificationMessage("Background alerts are enabled for this device, including while you are signed out.");
    } catch (notificationError) {
      console.error("Background notification setup failed:", notificationError);
      setBrowserNotificationMessage(
        notificationError instanceof Error
          ? notificationError.message
          : "Background notifications could not be enabled."
      );
    } finally {
      setBackgroundNotificationsBusy(false);
    }
  }

  async function logout() {
    setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        setError("Sign out could not be completed.");
        return;
      }
      window.location.assign("/login");
    } catch {
      setError("The server could not be reached. Sign out could not be completed.");
    }
  }

  return (
    <main className="account-page" data-theme={settings.theme}>
      <header className="account-page-header">
        <Link href="/" aria-label="Back to chats">←</Link>
        <h1>Settings</h1>
      </header>
      {error && <p className="auth-error account-error" role="alert">{error}</p>}
      <section className="account-panel">
        <h2>Appearance</h2>
        <label className="setting-row">
          <span><strong>Theme</strong><small>Choose light, dark, or follow your system</small></span>
          <select value={settings.theme} onChange={(event) => updateSetting("theme", event.target.value as SettingsData["theme"])} disabled={savingKey === "theme"}>
            <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
          </select>
        </label>
      </section>
      <section className="account-panel">
        <h2>Notifications</h2>
        <ToggleSetting title="Notifications" detail="Allow Connectify notifications" value={settings.allowNotifications} disabled={savingKey === "allowNotifications"} onChange={(value) => updateSetting("allowNotifications", value)} />
        <ToggleSetting title="Messages" detail="Notify me about direct messages" value={settings.messageNotifications} disabled={savingKey === "messageNotifications"} onChange={(value) => updateSetting("messageNotifications", value)} />
        <ToggleSetting title="Groups" detail="Notify me about group activity" value={settings.groupNotifications} disabled={savingKey === "groupNotifications"} onChange={(value) => updateSetting("groupNotifications", value)} />
        <ToggleSetting title="Notification sound" detail="Play a sound for new activity" value={settings.notificationSound} disabled={savingKey === "notificationSound"} onChange={(value) => updateSetting("notificationSound", value)} />
        <p className="auth-phone-note" role="status">
          {browserNotificationPermission === "denied"
            ? "Browser notifications are blocked. Change this site's notification permission in your browser settings."
            : browserNotificationPermission === "unsupported"
              ? "This browser does not support background push notifications."
              : backgroundNotificationsEnabled
                ? settings.allowNotifications
                  ? "Background alerts are enabled on this device. They can arrive while Connectify is closed or you are signed out."
                  : "This device is subscribed, but Connectify notifications are switched off in the setting above."
                : "Enable background alerts to receive new-message notifications while Connectify is closed or you are signed out. The notification text stays private."}
        </p>
        {browserNotificationMessage && <p className="auth-success" role="status">{browserNotificationMessage}</p>}
        <button
          className="auth-secondary"
          type="button"
          disabled={
            backgroundNotificationsBusy ||
            browserNotificationPermission === "unsupported" ||
            (browserNotificationPermission === "denied" && !backgroundNotificationsEnabled)
          }
          onClick={() => void toggleBackgroundNotifications()}
        >
          {backgroundNotificationsBusy
            ? "Updating…"
            : backgroundNotificationsEnabled
              ? "Turn off background alerts"
              : "Enable background alerts"}
        </button>
      </section>
      <section className="account-panel">
        <h2>Calls</h2>
        <ToggleSetting title="Incoming calls" detail="Allow voice and video call requests" value={settings.allowIncomingCalls} disabled={savingKey === "allowIncomingCalls"} onChange={(value) => updateSetting("allowIncomingCalls", value)} />
      </section>
      <section className="account-panel">
        <h2>Privacy</h2>
        <VisibilitySetting title="Last seen" value={settings.showLastSeen} disabled={savingKey === "showLastSeen"} onChange={(value) => updateSetting("showLastSeen", value)} />
        <VisibilitySetting title="Online status" value={settings.showOnline} disabled={savingKey === "showOnline"} onChange={(value) => updateSetting("showOnline", value)} />
        <VisibilitySetting title="Profile photo" value={settings.showPhoto} disabled={savingKey === "showPhoto"} onChange={(value) => updateSetting("showPhoto", value)} />
        <VisibilitySetting title="About" value={settings.showAbout} disabled={savingKey === "showAbout"} onChange={(value) => updateSetting("showAbout", value)} />
        <VisibilitySetting title="Phone number" value={settings.showPhone} disabled={savingKey === "showPhone"} onChange={(value) => updateSetting("showPhone", value)} />
        <ToggleSetting
          title="Phone discovery"
          detail={phoneVerified ? "Let people find you by your verified phone number" : "Verify your phone number first"}
          value={settings.discoverByPhone}
          disabled={!phoneVerified || savingKey === "discoverByPhone"}
          onChange={(value) => updateSetting("discoverByPhone", value)}
        />
        <ToggleSetting title="Read receipts" detail="Let people know when you have read their messages" value={settings.readReceipts} disabled={savingKey === "readReceipts"} onChange={(value) => updateSetting("readReceipts", value)} />
      </section>
      <section className="account-panel account-security">
        <h2>Account</h2>
        <Link href="/profile">Edit your profile</Link>
        <button className="account-secondary" type="button" onClick={logout}>Sign out</button>
      </section>
    </main>
  );
}

function ToggleSetting({
  title,
  detail,
  value,
  disabled,
  onChange
}: {
  title: string;
  detail: string;
  value: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="setting-row">
      <span><strong>{title}</strong><small>{detail}</small></span>
      <input type="checkbox" checked={value} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

function VisibilitySetting({
  title,
  value,
  disabled,
  onChange
}: {
  title: string;
  value: SettingsData["showLastSeen"];
  disabled: boolean;
  onChange: (value: SettingsData["showLastSeen"]) => void;
}) {
  return (
    <label className="setting-row">
      <span><strong>{title}</strong><small>Who can see this information</small></span>
      <select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value as SettingsData["showLastSeen"])}>
        <option value="everyone">Everyone</option><option value="contacts">Contacts</option><option value="nobody">Nobody</option>
      </select>
    </label>
  );
}
