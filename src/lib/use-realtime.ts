"use client";
import { useEffect, useRef } from "react";

/** Subscribe to realtime channels (SSE). The handler gets (channel, data). Reconnects automatically. */
export function useRealtime(channels: string[], onMessage: (channel: string, data: unknown) => void) {
  const handler = useRef(onMessage);
  useEffect(() => {
    handler.current = onMessage;
  });
  const key = channels.join("|");
  useEffect(() => {
    const qs = key
      .split("|")
      .filter(Boolean)
      .map((c) => `ch=${encodeURIComponent(c)}`)
      .join("&");
    const es = new EventSource(`/api/realtime?${qs}`);
    es.addEventListener("message", (e) => {
      const { channel, data } = JSON.parse((e as MessageEvent).data);
      handler.current(channel, data);
    });
    return () => es.close();
  }, [key]);
}
