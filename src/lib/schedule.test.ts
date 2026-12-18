import { describe, expect, it } from "vitest";
import { matches } from "./catalog";
import { digestDue, localParts } from "./schedule";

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
