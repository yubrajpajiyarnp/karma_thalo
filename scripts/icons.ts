// Generates the favicon, PWA and Apple icons from one SVG mark. Run: pnpm tsx scripts/icons.ts
// The mark (same drawing as src/components/brand/logo-mark.tsx): three board columns cut by one
// Himalayan ridge, a snow-capped golden peak in the middle, the sun rising behind it.
import { writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const INK = "#1b1f4b";

/** `inset` shrinks the drawing inside the canvas (maskable icons need a safe zone); `rounded` keeps the 24/100 corner. */
function mark(size: number, { inset = 0, rounded = true } = {}) {
  const k = (size - 2 * inset) / 100;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${rounded ? size * 0.24 : 0}" fill="${INK}"/>
  <defs><clipPath id="r"><path d="M0 100 V74 L50 14 L100 74 V100 Z"/></clipPath></defs>
  <g transform="translate(${inset} ${inset}) scale(${k})">
    <circle cx="75" cy="26" r="10" fill="#d9480f"/>
    <g clip-path="url(#r)">
      <rect x="15" y="14" width="20" height="68" rx="4" fill="#ffffff"/>
      <rect x="40" y="10" width="20" height="72" rx="4" fill="#ffc233"/>
      <rect x="65" y="14" width="20" height="68" rx="4" fill="#ffffff"/>
      <path d="M40 10 H60 V31 L55 27 L50 32 L45 27 L40 31 Z" fill="#ffffff"/>
    </g>
  </g>
</svg>`;
}

/** A .ico holding PNG images (supported by every current browser). */
function ico(pngs: { size: number; data: Buffer }[]) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, data }, i) => {
    const o = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, o);
    header.writeUInt8(size >= 256 ? 0 : size, o + 1);
    header.writeUInt16LE(1, o + 4);
    header.writeUInt16LE(32, o + 6);
    header.writeUInt32LE(data.length, o + 8);
    header.writeUInt32LE(offset, o + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p.data)]);
}

const png = (svg: string) => sharp(Buffer.from(svg)).png().toBuffer();

async function main() {
  const pub = path.join(process.cwd(), "public");
  const app = path.join(process.cwd(), "src/app");
  const files: [string, string][] = [
    ["icon-192.png", mark(192)],
    ["icon-512.png", mark(512)],
    ["icon-maskable-512.png", mark(512, { inset: 72, rounded: false })], // Android masks crop to the centre 80%
    ["apple-touch-icon.png", mark(180, { inset: 14, rounded: false })], // iOS rounds the corners itself
  ];
  for (const [name, svg] of files) writeFileSync(path.join(pub, name), await png(svg));
  writeFileSync(path.join(app, "icon.svg"), mark(64));
  writeFileSync(path.join(app, "favicon.ico"), ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(mark(size)) })))));
  writeFileSync(path.join(pub, "logo.svg"), mark(512));
  console.log(`wrote ${files.length + 1} icons to public/, plus src/app/icon.svg and src/app/favicon.ico`);
}
void main();
