"use client";

import Link from "next/link";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";

type ProfileData = {
  id: string;
  fullName: string;
  username: string;
  email: string;
  phoneNumber: string | null;
  about: string;
  photoUrl: string | null;
};

type SettingsData = {
  allowNotifications: boolean;
  messageNotifications: boolean;
  groupNotifications: boolean;
  notificationSound: boolean;
  theme: "light" | "dark" | "system";
  showLastSeen: "everyone" | "contacts" | "nobody";
  showOnline: "everyone" | "contacts" | "nobody";
  showPhoto: "everyone" | "contacts" | "nobody";
  showAbout: "everyone" | "contacts" | "nobody";
  showPhone: "everyone" | "contacts" | "nobody";
  readReceipts: boolean;
};

type ApiResult = { error?: string; user?: ProfileData; settings?: Partial<SettingsData>; privacy?: Partial<SettingsData> };

export function ProfilePageForm({ profile }: { profile: ProfileData }) {
  const [loading, setLoading] = useState(false);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [photoUrl, setPhotoUrl] = useState(profile.photoUrl);
  const photoInput = useRef<HTMLInputElement>(null);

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
          about: form.get("about")
        })
      });
      const result = (await response.json()) as ApiResult;
      if (!response.ok) {
        setError(result.error || "Profile could not be saved.");
        return;
      }
      setSuccess("Profile saved.");
    } catch {
      setError("The server could not be reached. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="account-page">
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
          <label><span>Phone number</span><input name="phoneNumber" type="tel" defaultValue={profile.phoneNumber || ""} maxLength={32} /></label>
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
  theme: "system",
  showLastSeen: "contacts",
  showOnline: "everyone",
  showPhoto: "everyone",
  showAbout: "everyone",
  showPhone: "contacts",
  readReceipts: true
};

export function SettingsPageForm({
  initialSettings,
  initialPrivacy
}: {
  initialSettings: Partial<SettingsData>;
  initialPrivacy: Partial<SettingsData>;
}) {
  const [settings, setSettings] = useState<SettingsData>({
    ...defaultSettings,
    ...initialSettings,
    ...initialPrivacy
  });
  const [error, setError] = useState("");
  const [savingKey, setSavingKey] = useState("");

  async function updateSetting<Key extends keyof SettingsData>(key: Key, value: SettingsData[Key]) {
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
      }
    } catch {
      setSettings((current) => ({ ...current, [key]: settings[key] }));
      setError("The server could not be reached. Setting was not saved.");
    } finally {
      setSavingKey("");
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
    <main className="account-page">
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
      </section>
      <section className="account-panel">
        <h2>Privacy</h2>
        <VisibilitySetting title="Last seen" value={settings.showLastSeen} disabled={savingKey === "showLastSeen"} onChange={(value) => updateSetting("showLastSeen", value)} />
        <VisibilitySetting title="Online status" value={settings.showOnline} disabled={savingKey === "showOnline"} onChange={(value) => updateSetting("showOnline", value)} />
        <VisibilitySetting title="Profile photo" value={settings.showPhoto} disabled={savingKey === "showPhoto"} onChange={(value) => updateSetting("showPhoto", value)} />
        <VisibilitySetting title="About" value={settings.showAbout} disabled={savingKey === "showAbout"} onChange={(value) => updateSetting("showAbout", value)} />
        <VisibilitySetting title="Phone number" value={settings.showPhone} disabled={savingKey === "showPhone"} onChange={(value) => updateSetting("showPhone", value)} />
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
