import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

// Automated accessibility check (WCAG 2.1 A/AA rules) on the main screens, in light and dark mode.
const PAGES = ["/", "/my-work", "/inbox", "/projects", "/people", "/calendar", "/chat/general", "/bugs", "/qa", "/ideas", "/reports", "/clients", "/docs", "/whiteboards", "/settings/notifications"];

for (const theme of ["light", "dark"] as const) {
  test(`no serious accessibility problems (${theme})`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript((t) => localStorage.setItem("kt-theme", t), theme);
    await signIn(page, "priya");
    const problems: string[] = [];
    for (const path of PAGES) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).exclude("nextjs-portal").analyze();
      for (const v of r.violations.filter((v) => v.impact === "serious" || v.impact === "critical"))
        problems.push(`${path} · ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });
}

test("client portal has no serious accessibility problems", async ({ page }) => {
  await signIn(page, "tara");
  for (const path of ["/portal", "/portal/files", "/portal/meetings"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).exclude("nextjs-portal").analyze();
    const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${path} · ${v.id}: ${v.nodes[0]?.target.join(" ")}`);
    expect(bad, bad.join("\n")).toEqual([]);
  }
});
