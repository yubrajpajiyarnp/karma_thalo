import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { diskPath } = await import("./storage");

describe("diskPath", () => {
  const base = "/srv/kt-storage";
  it("keeps keys inside the storage folder", () => {
    expect(diskPath("ws/abc/avatars/u1-128.webp", base)).toBe("/srv/kt-storage/ws/abc/avatars/u1-128.webp");
  });
  it("refuses keys that would escape it", () => {
    for (const k of ["../etc/passwd", "ws/../../x", "/etc/passwd", "ws//x", "ws/./x", "", "ws/a\0b"]) expect(() => diskPath(k, base)).toThrow("Invalid storage key");
  });
});
