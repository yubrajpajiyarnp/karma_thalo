"use client";
import { useState } from "react";
import { AlertTriangle, Check, Copy } from "lucide-react";

export type InviteOutcome = { email: string; url: string; emailed: true; transport: string } | { email: string; url: string; emailed: false; error: string };

function CopyLink({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold underline"
      onClick={() => void navigator.clipboard.writeText(url).then(() => setDone(true))}
    >
      {done ? <Check className="size-3" /> : <Copy className="size-3" />} {done ? "Copied" : "Copy link"}
    </button>
  );
}

/**
 * What happened to each invite email. "Sent" only appears when the provider accepted the message;
 * in development it also says the mail went to the local test inbox, not to the real address.
 */
export function InviteResult({ results, transport, catcherUrl }: { results: InviteOutcome[]; transport: string; catcherUrl: string | null }) {
  const sent = results.filter((r) => r.emailed);
  const failed = results.filter((r) => !r.emailed);
  const catcher = transport === "catcher";
  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      {sent.length > 0 && (
        <div role="status" className="rounded-xl border-2 border-success bg-success-bg p-3 text-sm text-success">
          <p className="font-semibold">
            {catcher
              ? `${sent.length} invite email${sent.length > 1 ? "s" : ""} delivered to the local test inbox (Mailpit), not to the real address${sent.length > 1 ? "es" : ""}.`
              : `Emailed ${sent.length} invite${sent.length > 1 ? "s" : ""}.`}{" "}
            Links are valid 7 days.
          </p>
          {catcher && catcherUrl && (
            <p className="mt-1 text-xs">
              Open{" "}
              <a href={catcherUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                the test inbox
              </a>{" "}
              to see them, or set the SMTP_* settings in .env to deliver for real.
            </p>
          )}
          <ul className="mt-2 flex flex-col gap-1">
            {sent.map((l) => (
              <li key={l.url} className="flex items-center gap-2">
                <span className="truncate font-mono text-xs">{l.email}</span>
                <CopyLink url={l.url} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {failed.length > 0 && (
        <div role="alert" className="rounded-xl border-2 border-critical bg-tint p-3 text-sm text-critical-text">
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="size-4" aria-hidden />
            {failed.length === 1 ? "The invite was saved, but the email didn't send." : `${failed.length} invites were saved, but their emails didn't send.`}
          </p>
          <p className="mt-1 text-xs">Copy the link and send it yourself, or fix email and press Resend under Pending invites.</p>
          <ul className="mt-2 flex flex-col gap-2">
            {failed.map((l) => (
              <li key={l.url} className="flex flex-col gap-0.5">
                <span className="flex items-center gap-2">
                  <span className="truncate font-mono text-xs">{l.email}</span>
                  <CopyLink url={l.url} />
                </span>
                {!l.emailed && <span className="text-xs">{l.error}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
