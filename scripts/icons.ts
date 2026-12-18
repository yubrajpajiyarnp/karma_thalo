// Generates the PWA / favicon PNGs from one SVG mark. Run: pnpm tsx scripts/icons.ts
import { writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

// The mark: a marigold "k" stroke shape on the accent square. Drawn as paths (no font needed).
function mark(size: number, padding: number, radius: number) {
  const s = size;
  const p = padding;
  const inner = s - 2 * p;
  const u = inner / 10;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
  <rect width="${s}" height="${s}" rx="${radius}" fill="#d9480f"/>
  <g transform="translate(${p} ${p})" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M${u * 1.5} ${u * 2.2} H${u * 8.5}" stroke="#ffffff" stroke-width="${u * 1.1}"/>
    <path d="M${u * 5} ${u * 2.2} V${u * 8.4}" stroke="#ffffff" stroke-width="${u * 1.1}"/>
    <path d="M${u * 5} ${u * 5.2} C ${u * 2.2} ${u * 3.6}, ${u * 1.4} ${u * 7.6}, ${u * 3.6} ${u * 7.4}" stroke="#ffffff" stroke-width="${u * 1}"/>
    <circle cx="${u * 7.4}" cy="${u * 6}" r="${u * 1.2}" fill="#ffc233" stroke="none"/>
  </g>
</svg>`;
}

const out = path.join(process.cwd(), "public");
const jobs: [string, number, number, number][] = [
  ["icon-192.png", 192, 24, 40],
  ["icon-512.png", 512, 64, 104],
  ["icon-maskable-512.png", 512, 120, 0], // safe zone for Android masks
  ["apple-touch-icon.png", 180, 26, 0],
];
async function main() {
  for (const [name, size, pad, r] of jobs) await sharp(Buffer.from(mark(size, pad, r))).png().toFile(path.join(out, name));
  writeFileSync(path.join(process.cwd(), "src/app/icon.svg"), mark(64, 8, 14));
  console.log(`wrote ${jobs.length} icons to public/ and src/app/icon.svg`);
}
void main();
