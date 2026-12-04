import AuthForm from "@/components/auth-form";

export const metadata = { title: "Create account · Connectify" };

export default function SignupPage() {
  return <AuthForm mode="register" />;
}
