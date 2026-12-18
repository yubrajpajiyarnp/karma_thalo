import { describe, expect, it } from "vitest";
import { autoPresence } from "./presence";

describe("autoPresence", () => {
  const base = { current: "online" as const, auto: false, inMeeting: false, onLeave: false };
  it("leaves people alone when nothing is on the calendar", () => expect(autoPresence(base)).toBeNull());
  it("moves online people into a meeting", () => expect(autoPresence({ ...base, inMeeting: true })).toEqual({ presence: "in_meeting", auto: true }));
  it("respects a manual offline during a meeting", () => expect(autoPresence({ ...base, current: "offline", inMeeting: true })).toBeNull());
  it("puts people on leave whatever they chose", () => expect(autoPresence({ ...base, current: "offline", onLeave: true })).toEqual({ presence: "on_leave", auto: true }));
  it("brings them back online when the meeting ends", () => expect(autoPresence({ ...base, current: "in_meeting", auto: true })).toEqual({ presence: "online", auto: false }));
  it("keeps a manual in-meeting", () => expect(autoPresence({ ...base, current: "in_meeting", auto: false })).toBeNull());
  it("keeps a manual on-leave", () => expect(autoPresence({ ...base, current: "on_leave", auto: false })).toBeNull());
  it("moves from calendar leave straight into a meeting", () => expect(autoPresence({ ...base, current: "on_leave", auto: true, inMeeting: true })).toEqual({ presence: "in_meeting", auto: true }));
});
