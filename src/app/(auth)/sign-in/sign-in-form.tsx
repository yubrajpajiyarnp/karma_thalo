"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/primitives";
import { authClient } from "@/lib/auth-client";

export function SignInForm({ googleEnabled, reset = false }: { googleEnabled: boolean; reset?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(reset ? "Password changed. Sign in with the new one." : null);
  const [busy, setBusy] = useState(false);

  async function onPassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await authClient.signIn.email({ email, password });
    setBusy(false);
    if (error) return setError(error.message ?? "Could not sign in. Check your email and password.");
    router.push("/");
    router.refresh();
  }

  async function onMagicLink() {
    if (!email) return setError("Enter your email first, then we'll send the link.");
    setBusy(true);
    setError(null);
    const { error } = await authClient.signIn.magicLink({ email, callbackURL: "/" });
    setBusy(false);
    if (error) return setError(error.message ?? "Could not send the link.");
    setInfo("Check your inbox: the sign-in link is valid for 5 minutes.");
  }

  return (
    <form onSubmit={onPassword} className="flex flex-col gap-4">
      <div>
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div>
        <div className="flex items-baseline justify-between">
          <Label htmlFor="password">Password</Label>
          <Link href="/forgot-password" className="text-xs font-semibold text-accent hover:underline">
            Forgot password?
          </Link>
        </div>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="rounded-lg border-2 border-critical bg-tint px-3 py-2 text-sm font-medium text-critical-text">
          {error}
        </p>
      )}
      {info && (
        <p role="status" className="rounded-lg border-2 border-success bg-success-bg px-3 py-2 text-sm font-medium text-success">
          {info}
        </p>
      )}
      <Button type="submit" size="lg" disabled={busy || !password}>
        Sign in
      </Button>
      <div className="flex items-center gap-3 text-xs text-muted">
        <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
      </div>
      <Button type="button" variant="secondary" disabled={busy} onClick={onMagicLink}>
        <Mail /> Email me a sign-in link
      </Button>
      {googleEnabled && (
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={() => authClient.signIn.social({ provider: "google", callbackURL: "/" })}
        >
          Continue with Google
        </Button>
      )}
    </form>
  );
}
