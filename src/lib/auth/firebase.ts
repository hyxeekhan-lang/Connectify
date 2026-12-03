import "server-only";

import { createRemoteJWKSet, errors, jwtVerify } from "jose";

const firebaseSigningKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
);

export class InvalidFirebaseTokenError extends Error {
  constructor() {
    super("The Google sign-in token is invalid.");
    this.name = "InvalidFirebaseTokenError";
  }
}

export class FirebaseConfigurationError extends Error {
  constructor() {
    super("NEXT_PUBLIC_FIREBASE_PROJECT_ID is not configured.");
    this.name = "FirebaseConfigurationError";
  }
}

export type GoogleIdentity = {
  email: string;
  fullName: string;
};

export async function verifyGoogleIdentityToken(token: string): Promise<GoogleIdentity> {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) throw new FirebaseConfigurationError();

  let payload;
  try {
    ({ payload } = await jwtVerify(token, firebaseSigningKeys, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId
    }));
  } catch (error) {
    if (error instanceof errors.JOSEError) throw new InvalidFirebaseTokenError();
    throw error;
  }

  const firebaseClaims = payload.firebase;
  if (
    typeof payload.sub !== "string" ||
    typeof payload.email !== "string" ||
    payload.email_verified !== true ||
    typeof firebaseClaims !== "object" ||
    firebaseClaims === null ||
    !("sign_in_provider" in firebaseClaims) ||
    firebaseClaims.sign_in_provider !== "google.com"
  ) {
    throw new InvalidFirebaseTokenError();
  }

  const email = payload.email.trim().toLowerCase();
  if (!email || email.length > 320 || !email.includes("@")) {
    throw new InvalidFirebaseTokenError();
  }

  const fullName = typeof payload.name === "string" ? payload.name.trim() : "";
  return {
    email,
    fullName: fullName.slice(0, 100) || email.split("@")[0]
  };
}
