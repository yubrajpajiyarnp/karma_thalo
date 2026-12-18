"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/primitives";
import { authClient } from "@/lib/auth-client";

export function ResetForm({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const pw = String(f.get("password") ?? "");
    const again = String(f.get("again") ?? "");
    if (pw.length < 10) return setError("Use at least 10 characters.");
    if (pw !== again) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    const { error } = await authClient.resetPassword({ newPassword: pw, token });
    setBusy(false);
    if (error) return setError(error.message ?? "This link has expired. Ask for a new one.");
    router.push("/sign-in?reset=1");
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div>
        <Label htmlFor="new-password">New password</Label>
        <Input id="new-password" type="password" autoComplete="new-password" name="password" required minLength={10} />
      </div>
      <div>
        <Label htmlFor="new-password-2">Type it again</Label>
        <Input id="new-password-2" type="password" autoComplete="new-password" name="again" required />
      </div>
      {error && (
        <p role="alert" className="rounded-lg border-2 border-critical bg-tint px-3 py-2 text-sm font-medium text-critical-text">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={busy}>
        Save new password
      </Button>
    </form>
  );
}
