import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "../auth-card";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token, error } = await searchParams;
  if (typeof token !== "string" || error)
    return (
      <AuthCard title="This link has expired" lead="Reset links work once, for one hour. Ask for a fresh one.">
        <Link href="/forgot-password" className="font-semibold text-accent underline">
          Send me a new link
        </Link>
      </AuthCard>
    );
  return (
    <AuthCard title="Choose a new password" lead="At least 10 characters. You'll be signed out everywhere else.">
      <ResetForm token={token} />
    </AuthCard>
  );
}
