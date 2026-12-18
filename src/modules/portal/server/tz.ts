import "server-only";
import { eq } from "drizzle-orm";
import { db, schema as s } from "@/server/db";

/** Date formatters in the viewer's own time zone (pages render on the server). */
export async function viewerFormat(userId: string) {
  const [u] = await db.select({ tz: s.user.timezone }).from(s.user).where(eq(s.user.id, userId));
  const timeZone = u?.tz || "UTC";
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone, ...o });
  return {
    day: f({ day: "numeric", month: "short" }),
    dayLong: f({ weekday: "long", day: "numeric", month: "long" }),
    time: f({ hour: "2-digit", minute: "2-digit", hour12: false }),
    month: f({ month: "short" }),
    dom: f({ day: "numeric" }),
    isToday: (d: Date) => f({ dateStyle: "short" }).format(d) === f({ dateStyle: "short" }).format(new Date()),
  };
}
