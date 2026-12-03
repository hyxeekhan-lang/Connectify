import AuthForm from "@/components/auth-form";
import { isPhoneOtpConfigured } from "@/lib/auth/phone-otp";

export const metadata = { title: "Create account · Connectify" };

export default function SignupPage() {
  return <AuthForm mode="register" smsVerificationAvailable={isPhoneOtpConfigured()} />;
}
