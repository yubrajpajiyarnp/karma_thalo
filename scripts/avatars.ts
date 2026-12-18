// Generates abstract placeholder "photos" for the demo staff (not real people).
// Run: pnpm tsx scripts/avatars.ts  → public/avatars/<key>.svg
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const BG = ["#FFC233", "#D9480F", "#0E6B5C", "#2B3A9E", "#A1122F", "#7A5AF8", "#F28C28", "#1B8A9E"];
const SKIN = ["#8D5524", "#C68642", "#E0AC69", "#F1C27D", "#6B4423", "#A0673C", "#D9A066", "#7C4A2D"];
const HAIR = ["#1B1F4B", "#2E1B0F", "#3B2414", "#111111", "#4A2C17", "#1F1A17", "#5A3A22", "#222222"];
const SHIRT = ["#FFFFFF", "#1B1F4B", "#FFF0E3", "#DCEFE9", "#FFE08A", "#F6F2EA", "#E6E2D9", "#C8CBE6"];

function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function avatarSvg(key: string) {
  const h = hash(key);
  const pick = <T>(arr: T[], shift: number) => arr[(h >>> shift) % arr.length]!;
  const bg = pick(BG, 0);
  const skin = pick(SKIN, 3);
  const hair = pick(HAIR, 6);
  const shirt = pick(SHIRT, 9);
  const longHair = (h >>> 12) % 2 === 0;
  const hairPath = longHair
    ? `<path d="M58 70c0-26 14-40 42-40s42 14 42 40v46c-8-6-12-18-12-30-10 4-50 4-60 0 0 12-4 24-12 30z" fill="${hair}"/>`
    : `<path d="M60 74c-2-26 14-42 40-42s42 16 40 42c-6-12-16-18-40-18s-34 6-40 18z" fill="${hair}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="256" height="256">
<rect width="200" height="200" fill="${bg}"/>
<circle cx="160" cy="40" r="26" fill="#ffffff" opacity=".18"/>
<path d="M30 200c4-38 34-58 70-58s66 20 70 58z" fill="${shirt}" stroke="#1B1F4B" stroke-width="4"/>
<rect x="88" y="118" width="24" height="28" rx="10" fill="${skin}"/>
<ellipse cx="100" cy="88" rx="36" ry="42" fill="${skin}" stroke="#1B1F4B" stroke-width="4"/>
${hairPath}
<circle cx="87" cy="92" r="4" fill="#1B1F4B"/><circle cx="113" cy="92" r="4" fill="#1B1F4B"/>
<path d="M90 110c6 5 14 5 20 0" stroke="#1B1F4B" stroke-width="4" fill="none" stroke-linecap="round"/>
</svg>`;
}

export const STAFF_KEYS = ["anika", "priya", "arjun", "rina", "sam", "rohan", "maya", "bikash", "tara"];

if (import.meta.url === pathToFileURL(process.argv[1]!).href) {
  const dir = path.join(process.cwd(), "public/avatars");
  mkdirSync(dir, { recursive: true });
  for (const k of STAFF_KEYS) writeFileSync(path.join(dir, `${k}.svg`), avatarSvg(k));
  console.log(`wrote ${STAFF_KEYS.length} avatars to public/avatars`);
}
