import { describe, expect, it } from "vitest";
import { formatExpiry, inviteEmail } from "./invite";

const base = {
  inviterName: "Priya Karki",
  workspaceName: "Aayatra Studio",
  roleName: "Member",
  teamName: "Design",
  url: "https://work.example.com/invite/abc123",
  expiresAt: new Date("2026-12-25T13:15:00Z"),
  timeZone: "Asia/Kathmandu",
};

describe("inviteEmail", () => {
  it("names the inviter, team, role, link and expiry in both versions", () => {
    const m = inviteEmail(base);
    expect(m.subject).toBe("Priya Karki invited you to join Aayatra Studio on कर्म थलो");
    for (const part of [m.text, m.html]) {
      expect(part).toContain("Priya Karki");
      expect(part).toContain("Aayatra Studio");
      expect(part).toContain("Member, Design team");
      expect(part).toContain("https://work.example.com/invite/abc123");
      expect(part).toContain("Friday, 25 December 2026 at 19:00 (Asia/Kathmandu)");
    }
  });

  it("shows the start date as a calendar day in both versions, and leaves it out when unset", () => {
    const m = inviteEmail({ ...base, startDate: new Date("2027-01-04") });
    expect(m.text).toContain("Start date: Monday, 4 January 2027");
    expect(m.html).toContain("Start date");
    expect(m.html).toContain("Monday, 4 January 2027");
    expect(inviteEmail(base).text).not.toContain("Start date");
  });

  it("leaves out the team when there is none", () => {
    expect(inviteEmail({ ...base, teamName: null }).text).toContain("Role: Member\n");
  });

  it("escapes names in the HTML", () => {
    const m = inviteEmail({ ...base, inviterName: `<img src=x onerror="alert(1)">`, teamName: "R&D" });
    expect(m.html).not.toContain("<img src=x");
    expect(m.html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(m.html).toContain("R&amp;D");
  });
});

describe("formatExpiry", () => {
  it("falls back to UTC for an unknown zone", () => {
    expect(formatExpiry(new Date("2026-12-25T13:15:00Z"), "Not/AZone")).toBe("Friday, 25 December 2026 at 13:15 (UTC)");
  });
});
