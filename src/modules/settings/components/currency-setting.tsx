"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormMessage, Label, Select } from "@/components/ui/primitives";
import { CURRENCIES, type Currency } from "@/lib/currency";
import { setWorkspaceCurrency } from "../server/workspace-actions";

export function CurrencySetting({ current, projectCurrencies }: { current: Currency; projectCurrencies: string[] }) {
  // How many projects are priced in something other than `c`.
  const otherProjects = (c: string) => projectCurrencies.filter((x) => x !== c).length;
  const router = useRouter();
  const [code, setCode] = useState<Currency>(current);
  const [apply, setApply] = useState(true);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const changing = code !== current;

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg({});
        start(async () => {
          const r = await setWorkspaceCurrency(code, apply && otherProjects(code) > 0);
          if (!r.ok) return setMsg({ error: r.error });
          setMsg({ ok: r.data?.moved ? `Saved. ${r.data.moved} ${r.data.moved === 1 ? "project" : "projects"} switched.` : "Saved." });
          router.refresh();
        });
      }}
    >
      <div>
        <Label htmlFor="ws-currency">Currency</Label>
        <Select id="ws-currency" value={code} onChange={(e) => setCode(e.target.value as Currency)}>
          {CURRENCIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </Select>
        <p className="mt-1 text-xs text-muted">New projects start in this currency, and totals on Home and Reports are shown in it. Each project can still pick its own.</p>
      </div>
      {otherProjects(code) > 0 && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={apply} onChange={(e) => setApply(e.target.checked)} />
          <span>
            Also switch {otherProjects(code)} existing {otherProjects(code) === 1 ? "project" : "projects"} priced in another currency. The amounts stay the same; only the currency changes.
          </span>
        </label>
      )}
      <FormMessage error={msg.error} success={msg.ok} />
      <Button type="submit" disabled={pending || (!changing && !(apply && otherProjects(code) > 0))} className="self-start">
        {pending ? "Saving…" : "Save currency"}
      </Button>
    </form>
  );
}
