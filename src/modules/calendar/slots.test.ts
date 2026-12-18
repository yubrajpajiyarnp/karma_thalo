import { describe, expect, it } from "vitest";
import { buildIcs, icsEscape, icsFold } from "@/lib/ics";
import { computeSlots, localClock, pickHost, type Host } from "./slots";

const host = (id: string, timezone = "UTC"): Host => ({ id, timezone, workingHours: { start: "09:00", end: "17:00", days: [1, 2, 3, 4, 5] } });
// Monday 14 Dec 2026, 06:00 UTC
const MON = new Date("2026-12-14T06:00:00Z");
const rules = { durationMin: 30, bufferMin: 0, minNoticeHours: 0, daysAhead: 1, mode: "round_robin" };

describe("booking slots", () => {
  it("only offers slots inside working hours", () => {
    const slots = computeSlots(rules, [host("a")], new Map(), MON);
    expect(slots[0]!.start.toISOString()).toBe("2026-12-14T09:00:00.000Z");
    expect(slots.at(-1)!.end.toISOString()).toBe("2026-12-14T17:00:00.000Z");
    expect(slots).toHaveLength(16);
  });

  it("respects the host's timezone", () => {
    // Kathmandu is UTC+5:45, so 09:00 local = 03:15 UTC, and slots sit on local :00 / :30.
    expect(localClock(new Date("2026-12-14T03:15:00Z"), "Asia/Kathmandu")).toEqual({ weekday: 1, minutes: 9 * 60 });
    const slots = computeSlots({ ...rules, daysAhead: 1 }, [host("a", "Asia/Kathmandu")], new Map(), new Date("2026-12-14T00:00:00Z"));
    expect(slots[0]!.start.toISOString()).toBe("2026-12-14T03:15:00.000Z");
    expect(slots[1]!.start.toISOString()).toBe("2026-12-14T03:45:00.000Z");
  });

  it("skips weekends", () => {
    const sat = new Date("2026-12-19T00:00:00Z");
    expect(computeSlots(rules, [host("a")], new Map(), sat)).toHaveLength(0);
  });

  it("removes busy times plus buffer", () => {
    const busy = new Map([["a", [{ start: new Date("2026-12-14T10:00:00Z"), end: new Date("2026-12-14T11:00:00Z") }]]]);
    const slots = computeSlots({ ...rules, bufferMin: 15 }, [host("a")], busy, MON).map((s) => s.start.toISOString().slice(11, 16));
    expect(slots).not.toContain("09:30"); // ends 10:00, buffer overlaps
    expect(slots).not.toContain("10:30");
    expect(slots).not.toContain("11:00"); // starts within the 15-min buffer
    expect(slots).toContain("09:00");
    expect(slots).toContain("11:30");
  });

  it("applies minimum notice", () => {
    const slots = computeSlots({ ...rules, minNoticeHours: 4 }, [host("a")], new Map(), MON);
    expect(slots[0]!.start.toISOString()).toBe("2026-12-14T10:00:00.000Z");
  });

  it("round-robin needs one free host, everyone needs all", () => {
    const busy = new Map([["a", [{ start: new Date("2026-12-14T09:00:00Z"), end: new Date("2026-12-14T17:00:00Z") }]]]);
    expect(computeSlots(rules, [host("a"), host("b")], busy, MON)[0]!.hostIds).toEqual(["b"]);
    expect(computeSlots({ ...rules, mode: "everyone" }, [host("a"), host("b")], busy, MON)).toHaveLength(0);
  });

  it("picks the host with the fewest bookings", () => {
    expect(pickHost(["a", "b"], new Map([["a", 3], ["b", 1]]))).toBe("b");
    expect(pickHost(["a", "b"], new Map())).toBe("a");
    expect(pickHost([], new Map())).toBeNull();
  });
});

describe("ics", () => {
  it("escapes and folds", () => {
    expect(icsEscape("a,b;c\nd\\")).toBe("a\\,b\\;c\\nd\\\\");
    const long = "DESCRIPTION:" + "x".repeat(200);
    expect(icsFold(long).split("\r\n ").every((l) => l.length <= 75)).toBe(true);
  });

  it("builds an invite", () => {
    const ics = buildIcs(
      [{ uid: "m1@karmathalo", start: new Date("2026-12-14T09:00:00Z"), end: new Date("2026-12-14T09:30:00Z"), title: "Kickoff, v2", attendees: [{ name: "Sam", email: "sam@example.test" }] }],
      { method: "REQUEST", now: new Date("2026-12-01T00:00:00Z") },
    );
    expect(ics).toContain("METHOD:REQUEST");
    expect(ics).toContain("DTSTART:20261214T090000Z");
    expect(ics).toContain("SUMMARY:Kickoff\\, v2");
    expect(ics).toContain("ATTENDEE;CN=Sam;ROLE=REQ-PARTICIPANT;RSVP=TRUE:mailto:sam@example.test");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("writes all-day events with an exclusive end date", () => {
    const ics = buildIcs([{ uid: "t1", start: new Date("2026-12-14T00:00:00Z"), end: new Date("2026-12-14T00:00:00Z"), allDay: true, title: "Due" }]);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261214");
    expect(ics).toContain("DTEND;VALUE=DATE:20261215");
  });
});
