import type { ReactNode } from "react";
import { LogoMark } from "@/components/brand/logo-mark";

/** The centred brand card shared by sign-in and password-reset pages. */
export function AuthCard({ title, lead, children, footer }: { title: string; lead: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-md">
        <p className="mb-6 flex items-center gap-2.5">
          <LogoMark className="size-11 shrink-0 rounded-[14px] shadow-hard-sm" />
          <span className="font-display text-2xl font-bold tracking-tight">
            कर्म थलो<span className="text-accent">.</span>
          </span>
        </p>
        <div className="card p-6 sm:p-8">
          <h1 className="headline text-4xl">
            {title}
            <span className="text-accent">.</span>
          </h1>
          <p className="mt-2 mb-6 text-sm text-muted">{lead}</p>
          {children}
        </div>
        {footer}
      </div>
    </main>
  );
}
