"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { resendInvite } from "../server/actions";

/** Re-sends the same invite email. Shows the outcome inline; on failure, offers the link to copy. */
export function ResendInviteButton({ id, email }: { id: string; email: string }) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<{ ok: string } | { error: string; url?: string } | null>(null);
  return (
    <div className="flex flex-col items-end gap-0.5">
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        aria-label={`Resend invite to ${email}`}
        onClick={() =>
          start(async () => {
            setState(null);
            const r = await resendInvite(id);
            if (!r.ok) return setState({ error: r.error });
            const out = r.data!.result;
            if (out.emailed) setState({ ok: r.data!.transport === "catcher" ? "Sent to test inbox" : "Sent" });
            else setState({ error: out.error, url: out.url });
          })
        }
      >
        {pending ? "Sending…" : "Resend"}
      </Button>
      {state && "ok" in state && (
        <span role="status" className="text-xs font-semibold text-success">
          {state.ok}
        </span>
      )}
      {state && "error" in state && (
        <span role="alert" className="max-w-64 text-right text-xs text-critical-text">
          Email failed: {state.error}
          {state.url && (
            <>
              {" "}
              <button type="button" className="font-semibold underline" onClick={() => void navigator.clipboard.writeText(state.url!)}>
                Copy link
              </button>
            </>
          )}
        </span>
      )}
    </div>
  );
}
