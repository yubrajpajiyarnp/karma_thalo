"use client";
import { useState, useTransition } from "react";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Card, CardTitle, FormMessage } from "@/components/ui/primitives";
import { sendTestEmail } from "../server/notification-actions";

const LABEL = {
  catcher: { chip: "Test inbox only", tone: "marigold", text: "Emails are caught by a local test inbox (Mailpit) and never reach real people. Set the SMTP_* settings in .env (e.g. Gmail with an App Password) to deliver for real." },
  smtp: { chip: "SMTP", tone: "success", text: "Emails are delivered through your SMTP server." },
  resend: { chip: "Resend", tone: "success", text: "Emails are delivered through Resend." },
} as const;

export function EmailDelivery({ kind, host, from, problem, catcherUrl }: { kind: keyof typeof LABEL; host: string | null; from: string; problem: string | null; catcherUrl: string | null }) {
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const l = LABEL[kind];
  return (
    <Card>
      <CardTitle>
        <span className="flex items-center gap-2">
          Email delivery <Chip tone={l.tone}>{l.chip}</Chip>
        </span>
      </CardTitle>
      <p className="text-sm text-muted">{l.text}</p>
      {problem && (
        <p role="alert" className="mt-2 rounded-lg border-2 border-critical bg-tint px-3 py-2 text-sm font-medium text-critical-text">
          {problem}
        </p>
      )}
      <p className="mt-1 font-mono text-xs text-muted">
        from {from}
        {host ? ` · via ${host}` : ""}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await sendTestEmail();
              if (!r.ok) return setMsg({ error: r.error });
              setMsg({ ok: r.data!.kind === "catcher" ? `Sent to ${r.data!.to}. Open the test inbox to see it.` : `Sent to ${r.data!.to}. Check your inbox (and spam).` });
            })
          }
        >
          <Mail /> Send me a test email
        </Button>
        {kind === "catcher" && catcherUrl && (
          <a href={catcherUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-accent underline">
            Open test inbox
          </a>
        )}
      </div>
      {msg.ok && (
        <p role="status" className="mt-2 text-sm text-success">
          {msg.ok}
        </p>
      )}
      <FormMessage error={msg.error ?? null} />
    </Card>
  );
}
