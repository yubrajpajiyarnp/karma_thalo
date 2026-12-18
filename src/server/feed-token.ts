import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Personal calendar feed URLs are `<userId>.<hmac>`: unguessable, no extra table, and they
// rotate for everyone if BETTER_AUTH_SECRET changes.
const secret = () => process.env.BETTER_AUTH_SECRET ?? "dev-secret";
const sign = (userId: string) => createHmac("sha256", secret()).update(`ics:${userId}`).digest("base64url").slice(0, 32);

export function feedToken(userId: string) {
  return `${userId}.${sign(userId)}`;
}

export function verifyFeedToken(token: string): string | null {
  const i = token.lastIndexOf(".");
  if (i < 1) return null;
  const userId = token.slice(0, i);
  const a = Buffer.from(token.slice(i + 1));
  const b = Buffer.from(sign(userId));
  return a.length === b.length && timingSafeEqual(a, b) ? userId : null;
}
