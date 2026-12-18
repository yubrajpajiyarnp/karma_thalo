// Calendar-driven presence (tested in presence.test.ts).
export type Presence = "online" | "in_meeting" | "on_leave" | "offline";

/**
 * What the calendar says someone's presence should be, or null to leave it alone.
 * Leave beats meetings. A meeting only moves people who are "online", so a manual
 * "offline" is respected. When the calendar no longer applies, only states the
 * calendar itself set are undone (back to "online").
 */
export function autoPresence(o: { current: Presence; auto: boolean; inMeeting: boolean; onLeave: boolean }): { presence: Presence; auto: boolean } | null {
  if (o.onLeave) return o.current === "on_leave" ? null : { presence: "on_leave", auto: true };
  if (o.inMeeting) {
    if (o.current === "online" || (o.auto && o.current === "on_leave")) return { presence: "in_meeting", auto: true };
    return null;
  }
  if (o.auto && (o.current === "in_meeting" || o.current === "on_leave")) return { presence: "online", auto: false };
  return null;
}
