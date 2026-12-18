import type { Metadata } from "next";
import { googleEnabled } from "@/server/auth";
import { AuthCard } from "../auth-card";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { reset } = await searchParams;
  return (
    <AuthCard
      title="Welcome back"
      lead="Sign in to your studio workspace."
      footer={process.env.NODE_ENV !== "production" && <p className="mt-4 text-center font-mono text-xs text-muted">Demo: priya@karmathalo.test · demo-password-123</p>}
    >
      <SignInForm googleEnabled={googleEnabled} reset={reset === "1"} />
    </AuthCard>
  );
}
