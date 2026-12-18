import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("quotes commas, quotes and newlines", () => {
    expect(toCsv([["a,b", 'say "hi"', "line\nbreak", null, 3]])).toBe('"a,b","say ""hi""","line\nbreak",,3\r\n');
  });
  it("neutralises formula injection", () => {
    expect(toCsv([["=HYPERLINK(1)", "+1", "-2", "@x", "ok"]])).toBe("'=HYPERLINK(1),'+1,'-2,'@x,ok\r\n");
  });
  it("writes dates as ISO", () => {
    expect(toCsv([[new Date("2026-01-02T03:04:05Z")]])).toBe("2026-01-02T03:04:05.000Z\r\n");
  });
});
