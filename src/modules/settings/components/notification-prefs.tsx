"use client";
import { useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BellOff, BellRing, Moon, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle, FormMessage, Select } from "@/components/ui/primitives";
import { EMAIL_DEFAULT, NOTIFICATION_KINDS } from "@/lib/catalog";
import { removePushSubscription, savePreferences, savePushSubscription, sendTestNotification, setDnd } from "../server/notification-actions";

type Prefs = Record<string, { email: boolean; push: boolean }>;

function b64ToUint8(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const noop = () => () => {};
function usePushSupport() {
  return useSyncExternalStore(
    noop,
    () => ("serviceWorker" in navigator && "PushManager" in window ? Notification.permission : "unsupported"),
    () => "unknown",
  );
}

export function NotificationPrefs({ initial, digest: initialDigest, dndLabel, vapidKey, hasPush }: { initial: Prefs; digest: string; dndLabel: string | null; vapidKey: string | null; hasPush: boolean }) {
  const router = useRouter();
  const [prefs, setPrefs] = useState<Prefs>(() =>
    Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k.kind, initial[k.kind] ?? { email: EMAIL_DEFAULT.has(k.kind), push: true }])),
  );
  const [digest, setDigest] = useState(initialDigest);
  const [msg, setMsg] = useState<{ error?: string; success?: string }>({});
  const [pending, start] = useTransition();
  const permission = usePushSupport();
  const [subscribed, setSubscribed] = useState(hasPush);

  const toggle = (kind: string, ch: "email" | "push") => setPrefs((p) => ({ ...p, [kind]: { ...p[kind]!, [ch]: !p[kind]![ch] } }));

  function save() {
    start(async () => {
      const r = await savePreferences({ prefs, digest: digest as "daily" });
      setMsg(r.ok ? { success: "Saved." } : { error: r.error });
    });
  }

  function dnd(minutes: number | "tomorrow" | null) {
    let until: Date | null = null;
    if (minutes === "tomorrow") {
      until = new Date();
      until.setDate(until.getDate() + 1);
      until.setHours(8, 0, 0, 0);
    } else if (minutes) until = new Date(Date.now() + minutes * 60_000);
    start(async () => {
      const r = await setDnd(until ? until.toISOString() : null);
      setMsg(r.ok ? { success: until ? "Do not disturb is on." : "Do not disturb is off." } : { error: r.error });
      router.refresh();
    });
  }

  async function enablePush() {
    if (!vapidKey) return;
    setMsg({});
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setMsg({ error: "Your browser blocked notifications. Allow them in the site settings, then try again." });
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(vapidKey) }));
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      const r = await savePushSubscription(json);
      if (!r.ok) return setMsg({ error: r.error });
      setSubscribed(true);
      setMsg({ success: "Push notifications are on for this browser." });
    } catch (e) {
      setMsg({ error: `Couldn't turn on push: ${(e as Error).message}` });
    }
  }

  async function disablePush() {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await removePushSubscription(sub.endpoint);
      await sub.unsubscribe();
    }
    setSubscribed(false);
    setMsg({ success: "Push is off for this browser." });
  }

  return (
    <div className="flex flex-col gap-6">
      <FormMessage error={msg.error} success={msg.success} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle>
            <span className="flex items-center gap-2">
              <Moon className="size-5" /> Do not disturb
            </span>
          </CardTitle>
          <p className="mb-3 text-sm text-muted">{dndLabel ? `On until ${dndLabel}. Emergencies still reach you.` : "Pause email and push for a while. Emergencies always get through."}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => dnd(60)}>
              1 hour
            </Button>
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => dnd(240)}>
              4 hours
            </Button>
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => dnd("tomorrow")}>
              Until 8am tomorrow
            </Button>
            {dndLabel && (
              <Button size="sm" disabled={pending} onClick={() => dnd(null)}>
                Turn off
              </Button>
            )}
          </div>
        </Card>
        <Card>
          <CardTitle>
            <span className="flex items-center gap-2">
              <BellRing className="size-5" /> Push on this device
            </span>
          </CardTitle>
          {/* "Send a test" always works: it lands in the Inbox, and on this device too when push is on. */}
          <div className="flex flex-wrap items-center gap-2">
            {!vapidKey ? (
              <p className="w-full text-sm text-muted">Push isn&apos;t set up on this server yet (an admin adds VAPID keys; see README). Tests still reach your Inbox.</p>
            ) : permission === "unsupported" ? (
              <p className="w-full text-sm text-muted">This browser doesn&apos;t support push. On iPhone, add कर्म थलो to your Home Screen first.</p>
            ) : subscribed && permission === "granted" ? (
              <Button size="sm" variant="secondary" onClick={disablePush}>
                <BellOff /> Turn off push here
              </Button>
            ) : (
              <Button size="sm" onClick={enablePush}>
                <BellRing /> Turn on push
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => void (await sendTestNotification()))}>
              <Send /> Send a test
            </Button>
          </div>
        </Card>
      </div>

      <Card>
        <CardTitle>What reaches you, and where</CardTitle>
        <p className="-mt-2 mb-3 text-sm text-muted">Everything lands in your inbox. Choose what also comes by email or push.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="label-mono text-left text-muted">
                <th scope="col" className="border-b-2 border-outline py-2">Notification</th>
                <th scope="col" className="w-20 border-b-2 border-outline py-2 text-center">Email</th>
                <th scope="col" className="w-20 border-b-2 border-outline py-2 text-center">Push</th>
              </tr>
            </thead>
            <tbody>
              {NOTIFICATION_KINDS.map((k) => {
                const locked = k.kind === "incident";
                return (
                  <tr key={k.kind}>
                    <td className="border-b border-line py-2.5">
                      <span className="block font-semibold">{k.label}</span>
                      <span className="block text-xs text-muted">{k.hint}</span>
                    </td>
                    {(["email", "push"] as const).map((ch) => (
                      <td key={ch} className="border-b border-line text-center">
                        <input
                          type="checkbox"
                          className="size-5 accent-[var(--accent)]"
                          aria-label={`${k.label} by ${ch}`}
                          checked={locked || prefs[k.kind]![ch]}
                          disabled={locked}
                          onChange={() => toggle(k.kind, ch)}
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Email digest of unread notifications
            <Select aria-label="Digest" className="w-56" value={digest} onChange={(e) => setDigest(e.target.value)}>
              <option value="daily">Daily, 8am your time</option>
              <option value="weekly">Weekly, Monday 8am</option>
              <option value="off">Off</option>
            </Select>
          </label>
          <Button onClick={save} disabled={pending}>
            {pending ? "Saving…" : "Save preferences"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
