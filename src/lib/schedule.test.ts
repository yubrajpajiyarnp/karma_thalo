import { describe, expect, it } from "vitest";
import { matches } from "./catalog";
import { digestDue, endOfLocalDay, localParts, zoneOffset } from "./schedule";

describe("localParts", () => {
  it("reads the hour and weekday in the person's zone", () => {
    // 02:15Z on Mon 21 Dec 2026 = 08:00 in Kathmandu (+05:45)
    expect(localParts(new Date("2026-12-21T02:15:00Z"), "Asia/Kathmandu")).toEqual({ hour: 8, weekday: 1 });
    expect(localParts(new Date("2026-12-21T02:15:00Z"), "America/New_York")).toEqual({ hour: 21, weekday: 0 });
  });
});

describe("digestDue", () => {
  const at8 = new Date("2026-12-21T02:15:00Z"); // Mon 08:00 Kathmandu
  const base = { digest: "daily", tz: "Asia/Kathmandu", lastDigestAt: null, dndUntil: null };
  it("is due at 8am local", () => expect(digestDue(base, at8)).toBe(true));
  it("is not due at other hours", () => expect(digestDue({ ...base, tz: "UTC" }, at8)).toBe(false));
  it("is not sent twice in a day", () => expect(digestDue({ ...base, lastDigestAt: new Date(at8.getTime() - 3_600_000) }, at8)).toBe(false));
  it("is sent again the next day", () => expect(digestDue({ ...base, lastDigestAt: new Date(at8.getTime() - 24 * 3_600_000) }, at8)).toBe(true));
  it("weekly only on Mondays", () => {
    expect(digestDue({ ...base, digest: "weekly" }, at8)).toBe(true);
    expect(digestDue({ ...base, digest: "weekly" }, new Date("2026-12-22T02:15:00Z"))).toBe(false);
  });
  it("respects off and do-not-disturb", () => {
    expect(digestDue({ ...base, digest: "off" }, at8)).toBe(false);
    expect(digestDue({ ...base, dndUntil: new Date(at8.getTime() + 60_000) }, at8)).toBe(false);
  });
});

describe("automation conditions", () => {
  it("matches eq / neq, case-insensitive", () => {
    expect(matches([{ field: "severity", op: "eq", value: "critical" }], { severity: "critical" })).toBe(true);
    expect(matches([{ field: "status", op: "eq", value: "Not_Satisfied" }], { status: "not_satisfied" })).toBe(true);
    expect(matches([{ field: "severity", op: "neq", value: "low" }], { severity: "low" })).toBe(false);
  });
  it("needs every condition", () => {
    const c = [
      { field: "severity", op: "eq" as const, value: "critical" },
      { field: "status", op: "eq" as const, value: "open" },
    ];
    expect(matches(c, { severity: "critical", status: "open" })).toBe(true);
    expect(matches(c, { severity: "critical", status: "fixed" })).toBe(false);
  });
  it("no conditions always matches", () => expect(matches([], {})).toBe(true));
});

describe("endOfLocalDay", () => {
  it("knows the zone offset", () => {
    expect(zoneOffset(new Date("2026-12-21T02:15:00Z"), "Asia/Kathmandu")).toBe((5 * 60 + 45) * 60_000);
    expect(zoneOffset(new Date("2026-12-21T02:15:00Z"), "America/New_York")).toBe(-5 * 3_600_000);
  });
  it("ends the day at local midnight", () => {
    // 20:00Z Dec 21 is already Dec 22 01:45 in Kathmandu → day ends Dec 22 18:14:59.999Z
    expect(endOfLocalDay(new Date("2026-12-21T20:00:00Z"), "Asia/Kathmandu").toISOString()).toBe("2026-12-22T18:14:59.999Z");
    // same instant is Dec 21 15:00 in New York → ends Dec 22 04:59:59.999Z
    expect(endOfLocalDay(new Date("2026-12-21T20:00:00Z"), "America/New_York").toISOString()).toBe("2026-12-22T04:59:59.999Z");
    expect(endOfLocalDay(new Date("2026-12-21T20:00:00Z"), "UTC").toISOString()).toBe("2026-12-21T23:59:59.999Z");
  });
  it("handles a DST change inside the day", () => {
    // 8 Mar 2026: New York springs forward; the day ends at 04:00Z on the 9th (EDT, -4h)
    expect(endOfLocalDay(new Date("2026-03-08T12:00:00Z"), "America/New_York").toISOString()).toBe("2026-03-09T03:59:59.999Z");
  });
});
