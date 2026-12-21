"use client";
import { useEffect, useRef } from "react";

// One live connection per browser tab, shared by every component that listens (toasts, chat,
// boards, emergencies…). Browsers allow only ~6 connections per site over HTTP/1.1; one stream
// per component used to use them all up, and then clicks and page loads queued behind them.
//
// Prefers Server-Sent Events. If the stream doesn't get through (some shared hosts buffer
// responses), it falls back to polling /api/realtime/poll every 2 s (15 s in a hidden tab).

type Handler = (channel: string, data: unknown) => void;
type Sub = { channels: string[]; on: { current: Handler }; ready?: { current: (() => void) | undefined } };

const subs = new Set<Sub>();
let es: EventSource | null = null;
let connectedKey = "";
let syncTimer: ReturnType<typeof setTimeout> | undefined;
let readyTimer: ReturnType<typeof setTimeout> | undefined;
let pollTimer: ReturnType<typeof setTimeout> | undefined;
let mode: "sse" | "poll" = "sse";
let failures = 0;
let since = 0;

const wanted = () => [...new Set([...subs].flatMap((s) => s.channels))].filter(Boolean).sort();
const query = (chs: string[]) => chs.map((c) => `ch=${encodeURIComponent(c)}`).join("&");

function deliver(channel: string, data: unknown) {
  for (const s of subs) if (s.channels.includes(channel)) s.on.current(channel, data);
}
function announceReady() {
  // After (re)connecting, events may have been missed: listeners that keep local state refetch.
  for (const s of subs) s.ready?.current?.();
}

function stop() {
  es?.close();
  es = null;
  clearTimeout(readyTimer);
  clearTimeout(pollTimer);
}

function startSse(chs: string[]) {
  const src = new EventSource(`/api/realtime?${query(chs)}`);
  es = src;
  // No "ready" within 5 s means something in between is holding the stream back.
  readyTimer = setTimeout(() => {
    if (es === src) fallBackToPolling();
  }, 5_000);
  src.addEventListener("ready", () => {
    clearTimeout(readyTimer);
    failures = 0;
    announceReady();
  });
  // The server says this host should poll (REALTIME=poll).
  src.addEventListener("poll", () => {
    if (es === src) fallBackToPolling();
  });
  src.addEventListener("message", (e) => {
    const { channel, data } = JSON.parse((e as MessageEvent).data);
    deliver(channel, data);
  });
  src.addEventListener("error", () => {
    // EventSource retries by itself; after repeated failures, poll instead.
    if (++failures >= 3 && es === src) fallBackToPolling();
  });
}

function fallBackToPolling() {
  stop();
  mode = "poll";
  since = 0;
  void poll();
}

async function poll() {
  const chs = wanted();
  if (!chs.length || mode !== "poll") return;
  try {
    const res = await fetch(`/api/realtime/poll?${query(chs)}&since=${since}`, { cache: "no-store" });
    if (res.ok) {
      const body = (await res.json()) as { now: number; events: { ts: number; channel: string; data: unknown }[] };
      const first = since === 0;
      for (const e of body.events) deliver(e.channel, e.data);
      since = Math.max(body.now, ...body.events.map((e) => e.ts));
      if (first) announceReady();
    }
  } catch {
    /* offline: try again next tick */
  }
  clearTimeout(pollTimer);
  pollTimer = setTimeout(() => void poll(), document.hidden ? 15_000 : 2_000);
}

function connect() {
  const chs = wanted();
  const key = chs.join("|");
  if (key === connectedKey && (es || mode === "poll")) return;
  connectedKey = key;
  stop();
  if (!chs.length) return;
  if (mode === "poll") {
    since = 0;
    void poll();
  } else startSse(chs);
}

/** Debounced: components mounting together share one (re)connect. */
function sync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(connect, 25);
}

if (typeof document !== "undefined")
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && mode === "poll") void poll();
  });

/**
 * Subscribe to realtime channels. The handler gets (channel, data). `onReady` runs whenever the
 * connection (re)starts, so components holding local state can refetch what they missed.
 */
export function useRealtime(channels: string[], onMessage: Handler, onReady?: () => void) {
  const on = useRef(onMessage);
  const ready = useRef(onReady);
  useEffect(() => {
    on.current = onMessage;
    ready.current = onReady;
  });
  const key = channels.join("|");
  useEffect(() => {
    const sub: Sub = { channels: key.split("|"), on, ready };
    subs.add(sub);
    sync();
    return () => {
      subs.delete(sub);
      sync();
    };
  }, [key]);
}
