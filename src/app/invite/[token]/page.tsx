import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/primitives";
import { findOpenInvite } from "@/server/invites";
import { acceptInviteAction } from "./actions";

export const metadata: Metadata = { title: "Join your team" };

export default async function InvitePage({ params, searchParams }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const { error } = await searchParams;
  const inv = await findOpenInvite(token);

  return (
    <main className="grid min-h-screen place-items-center p-4">
      <div className="card w-full max-w-md p-6 sm:p-8">
        {!inv ? (
          <>
            <h1 className="headline text-4xl">
              This invite has expired<span className="text-accent">.</span>
            </h1>
            <p className="mt-3 text-muted">It was already used, or it&apos;s more than 7 days old. Ask your admin for a fresh link.</p>
            <Button asChild variant="secondary" className="mt-6">
              <Link href="/sign-in">Go to sign in</Link>
            </Button>
          </>
        ) : (
          <>
            <p className="label-mono text-muted">{inv.workspaceName}</p>
            <h1 className="headline mt-2 text-4xl">
              Join the team<span className="text-accent">.</span>
            </h1>
            <p className="mt-2 mb-6 text-sm text-muted">
              You&apos;re joining as <strong className="text-text">{inv.roleName}</strong>. Photo, time zone and working hours come next.
            </p>
            <form action={acceptInviteAction} className="flex flex-col gap-4">
              <input type="hidden" name="token" value={token} />
              <div>
                <Label htmlFor="email">Email</Label>
                <Input id="email" value={inv.email} readOnly disabled />
              </div>
              <div>
                <Label htmlFor="name">Your name</Label>
                <Input id="name" name="name" required minLength={2} autoComplete="name" />
              </div>
              <div>
                <Label htmlFor="password">Choose a password</Label>
                <Input id="password" name="password" type="password" required minLength={10} autoComplete="new-password" />
                <p className="mt-1 text-xs text-muted">At least 10 characters.</p>
              </div>
              {typeof error === "string" && (
                <p role="alert" className="rounded-lg border-2 border-critical bg-tint px-3 py-2 text-sm font-medium text-critical-text">
                  {error}
                </p>
              )}
              <Button type="submit" size="lg">
                Join {inv.workspaceName}
              </Button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
