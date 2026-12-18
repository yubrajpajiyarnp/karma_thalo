"use client";
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/primitives";
import { authClient } from "@/lib/auth-client";

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Read the field on submit (not controlled), so text typed before hydration isn't lost.
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
    setEmail(email);
    setBusy(true);
    setError(null);
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
    setBusy(false);
    if (error) return setError(error.message ?? "Could not send the email. Try again in a minute.");
    setSent(true);
  }

  if (sent)
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="rounded-lg border-2 border-success bg-success-bg px-3 py-2 text-sm font-medium text-success">
          If {email} has an account, a reset link is on its way. It works for one hour.
        </p>
        <Link href="/sign-in" className="text-sm font-semibold text-accent underline">
          Back to sign in
        </Link>
      </div>
    );

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div>
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      {error && (
        <p role="alert" className="rounded-lg border-2 border-critical bg-tint px-3 py-2 text-sm font-medium text-critical-text">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={busy}>
        Send reset link
      </Button>
      <Link href="/sign-in" className="text-center text-sm font-semibold text-muted hover:text-text">
        Back to sign in
      </Link>
    </form>
  );
}
