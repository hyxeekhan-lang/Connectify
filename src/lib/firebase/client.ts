"use client";

import { getApps, initializeApp } from "@firebase/app";
import { getAuth } from "@firebase/auth";

export function getFirebaseAuth() {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID;

  if (!apiKey || !authDomain || !projectId || !appId) return null;

  const app =
    getApps().find((existingApp) => existingApp.name === "connectify-firebase") ??
    initializeApp(
      { apiKey, authDomain, projectId, appId },
      "connectify-firebase"
    );

  return getAuth(app);
}
