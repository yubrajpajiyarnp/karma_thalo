import type { Metadata } from "next";
import { googleEnabled } from "@/server/auth";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-md">
        <p className="mb-6 flex items-center gap-2.5">
          <span
            aria-hidden
            className="grid size-10 place-items-center rounded-xl border-2 border-outline bg-accent font-display text-xl font-bold text-on-accent shadow-hard-sm"
          >
            क
          </span>
          <span className="font-display text-2xl font-bold tracking-tight">
            कर्म थलो<span className="text-accent">.</span>
          </span>
        </p>
        <div className="card p-6 sm:p-8">
          <h1 className="headline text-4xl">
            Welcome back<span className="text-accent">.</span>
          </h1>
          <p className="mt-2 mb-6 text-sm text-muted">Sign in to your studio workspace.</p>
          <SignInForm googleEnabled={googleEnabled} />
        </div>
        {process.env.NODE_ENV !== "production" && (
          <p className="mt-4 text-center font-mono text-xs text-muted">Demo: priya@karmathalo.test · demo-password-123</p>
        )}
      </div>
    </main>
  );
}
