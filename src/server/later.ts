import "server-only";
import { after } from "next/server";

/**
 * Run slow follow-up work (email, web push) after the response has been sent. Inside a request
 * that's Next's after(); outside one (background jobs) it simply runs without being awaited.
 */
export function later(fn: () => Promise<unknown>) {
  const go = () => fn().catch((e) => console.error("[later]", (e as Error).message));
  try {
    after(go);
  } catch {
    void go();
  }
}
