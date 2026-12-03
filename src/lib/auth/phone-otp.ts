import "server-only";

const TWILIO_API_URL = "https://verify.twilio.com/v2/Services";

export class PhoneOtpNotConfiguredError extends Error {
  constructor() {
    super("Phone verification is unavailable because SMS is not configured.");
    this.name = "PhoneOtpNotConfiguredError";
  }
}

export class PhoneOtpProviderError extends Error {
  constructor() {
    super("The SMS verification provider could not complete the request.");
    this.name = "PhoneOtpProviderError";
  }
}

function getTwilioConfig() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const verifyServiceSid = process.env.TWILIO_VERIFY_SERVICE_SID;
  if (!accountSid || !authToken || !verifyServiceSid) {
    throw new PhoneOtpNotConfiguredError();
  }
  return { accountSid, authToken, verifyServiceSid };
}

function twilioHeaders(accountSid: string, authToken: string): HeadersInit {
  return {
    Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`,
    "Content-Type": "application/x-www-form-urlencoded"
  };
}

export function isPhoneOtpConfigured(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_VERIFY_SERVICE_SID
  );
}

export async function sendPhoneOtp(phoneNumber: string): Promise<void> {
  const { accountSid, authToken, verifyServiceSid } = getTwilioConfig();
  const response = await fetch(
    `${TWILIO_API_URL}/${encodeURIComponent(verifyServiceSid)}/Verifications`,
    {
      method: "POST",
      headers: twilioHeaders(accountSid, authToken),
      body: new URLSearchParams({ To: phoneNumber, Channel: "sms" }),
      cache: "no-store"
    }
  );
  if (!response.ok) throw new PhoneOtpProviderError();
}

export async function verifyPhoneOtp(phoneNumber: string, code: string): Promise<boolean> {
  const { accountSid, authToken, verifyServiceSid } = getTwilioConfig();
  const response = await fetch(
    `${TWILIO_API_URL}/${encodeURIComponent(verifyServiceSid)}/VerificationCheck`,
    {
      method: "POST",
      headers: twilioHeaders(accountSid, authToken),
      body: new URLSearchParams({ To: phoneNumber, Code: code }),
      cache: "no-store"
    }
  );

  if (response.status === 404) return false;
  if (!response.ok) throw new PhoneOtpProviderError();
  const result = (await response.json()) as { status?: string };
  return result.status === "approved";
}
