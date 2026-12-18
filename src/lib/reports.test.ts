import { describe, expect, it } from "vitest";
import { burndown, median, onTimeRate, perWeek, weekIndex, weekStarts } from "./reports";

const now = new Date("2026-12-18T10:00:00Z"); // a Friday
describe("weeks", () => {
  const w = weekStarts(now, 3);
  it("starts on Mondays, oldest first, ending this week", () => {
    expect(w.map((d) => d.toISOString().slice(0, 10))).toEqual(["2026-11-30", "2026-12-07", "2026-12-14"]);
  });
  it("buckets dates", () => {
    expect(weekIndex(w, new Date("2026-12-14T00:00:00Z"))).toBe(2);
    expect(weekIndex(w, new Date("2026-12-13T23:59:59Z"))).toBe(1);
    expect(weekIndex(w, new Date("2026-11-29T12:00:00Z"))).toBe(-1);
    expect(perWeek(w, [new Date("2026-12-01"), new Date("2026-12-02"), null, new Date("2026-12-15"), new Date("2025-01-01")])).toEqual([2, 0, 1]);
  });
});

describe("median", () => {
  it("handles odd, even and empty", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe("burndown", () => {
  it("counts tasks still open at each week's end", () => {
    const w = weekStarts(now, 3);
    const t = [
      { createdAt: new Date("2026-11-30"), completedAt: new Date("2026-12-08") },
      { createdAt: new Date("2026-11-30"), completedAt: null },
      { createdAt: new Date("2026-12-09"), completedAt: null },
    ];
    expect(burndown(w, t)).toEqual([2, 2, 2]);
    expect(burndown(w, t.slice(0, 2))).toEqual([2, 1, 1]);
  });
});

describe("onTimeRate", () => {
  it("counts a task finished on its due day as on time", () => {
    const due = new Date("2026-12-10T00:00:00Z");
    expect(onTimeRate([{ dueAt: due, completedAt: new Date("2026-12-10T18:00:00Z") }, { dueAt: due, completedAt: new Date("2026-12-12T09:00:00Z") }])).toBe(50);
    expect(onTimeRate([{ dueAt: null, completedAt: now }])).toBeNull();
  });
});
