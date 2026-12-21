// Builds the upload package for cPanel's "Setup Node.js App" (Phusion Passenger).
//   pnpm build:cpanel                → dist-cpanel/ and dist-cpanel.zip
// Upload the zip to the application root, extract it, set the startup file to app.js and the
// environment variables in cPanel, then Restart. Full steps: docs/deploy.md#cpanel.
//
// Built on any machine: the only native module (sharp, for avatar resizing) is swapped for its
// Linux x64 build, which is what cPanel servers run.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const out = path.join(root, "dist-cpanel");
const distDir = ".next-cpanel";
const run = (cmd, args, env = {}, cwd = root) => execFileSync(cmd, args, { stdio: "inherit", cwd, env: { ...process.env, ...env } });

/**
 * pnpm keeps packages in node_modules/.pnpm/<id>/node_modules/<name> and links them together.
 * Symlinks don't survive every zip/extract (cPanel's File Manager), and plain copies of the
 * links can't find each other, so lay the packages out flat: node_modules/<name>. The traced
 * server needs few packages and each comes in one version; a second version would be an error.
 */
function flattenPnpm(from, to) {
  mkdirSync(to, { recursive: true });
  const store = path.join(from, ".pnpm");
  const seen = new Map();
  for (const id of existsSync(store) ? readdirSync(store) : []) {
    const nm = path.join(store, id, "node_modules");
    if (!existsSync(nm)) continue;
    for (const top of readdirSync(nm)) {
      const names = top.startsWith("@") ? readdirSync(path.join(nm, top)).map((n) => `${top}/${n}`) : [top];
      for (const name of names) {
        const src = path.join(nm, name);
        if (lstatSync(src).isSymbolicLink()) continue; // a link to another package's real folder
        if (seen.has(name)) throw new Error(`Two versions of ${name} (${seen.get(name)}, ${id}); flattening would pick one`);
        seen.set(name, id);
        cpSync(src, path.join(to, name), { recursive: true });
      }
    }
  }
  // Packages outside .pnpm that are real folders (rare with pnpm).
  for (const top of readdirSync(from)) {
    if (top === ".pnpm") continue;
    const names = top.startsWith("@") ? readdirSync(path.join(from, top)).map((n) => `${top}/${n}`) : [top];
    for (const name of names) {
      const src = path.join(from, name);
      if (!lstatSync(src).isSymbolicLink() && !seen.has(name)) cpSync(src, path.join(to, name), { recursive: true });
    }
  }
  console.log(`  ${seen.size} packages`);
}

console.log("→ next build");
// Clear old output first, or the build's file tracer copies it into the new package.
for (const d of [distDir, "dist-cpanel", "dist-cpanel.zip"]) rmSync(path.join(root, d), { recursive: true, force: true });
run("pnpm", ["exec", "next", "build"], { KT_JOBS: "off", NEXT_DIST_DIR: distDir, NEXT_TELEMETRY_DISABLED: "1" });

console.log("→ bundle migrate / create-owner");
run("node", ["scripts/build-scripts.mjs"]);

console.log("→ assemble dist-cpanel/");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const standalone = path.join(root, distDir, "standalone");
// Everything except node_modules as-is; node_modules flattened below.
for (const entry of readdirSync(standalone)) if (entry !== "node_modules") cpSync(path.join(standalone, entry), path.join(out, entry), { recursive: true });
flattenPnpm(path.join(standalone, "node_modules"), path.join(out, "node_modules"));
cpSync(path.join(root, distDir, "static"), path.join(out, distDir, "static"), { recursive: true });
cpSync(path.join(root, "public"), path.join(out, "public"), { recursive: true });
cpSync(path.join(root, "drizzle"), path.join(out, "drizzle"), { recursive: true });
cpSync(path.join(root, "dist-scripts"), path.join(out, "scripts"), { recursive: true });
// Never ship local secrets or data.
for (const f of [".env", ".env.local", ".env.production", "storage", ".mail-outbox", ".mail-outbox-e2e", "dist-cpanel"]) rmSync(path.join(out, f), { recursive: true, force: true });

console.log("→ sharp for Linux x64");
const sharpPkg = JSON.parse(readFileSync(path.join(root, "node_modules/sharp/package.json"), "utf8"));
const linux = Object.entries(sharpPkg.optionalDependencies).filter(([name]) => /linux-x64$/.test(name) && !name.includes("musl"));
const tmp = path.join(root, distDir, "sharp-linux");
mkdirSync(tmp, { recursive: true });
for (const [name, version] of linux) {
  const file = execFileSync("npm", ["pack", `${name}@${version}`, "--silent", "--pack-destination", tmp], { encoding: "utf8" }).trim().split("\n").pop();
  const dest = path.join(out, "node_modules", name);
  mkdirSync(dest, { recursive: true });
  run("tar", ["-xzf", path.join(tmp, file), "-C", dest, "--strip-components=1"]);
}
for (const extra of ["sharp-darwin-arm64", "sharp-libvips-darwin-arm64", "sharp-darwin-x64", "sharp-libvips-darwin-x64"]) rmSync(path.join(out, "node_modules/@img", extra), { recursive: true, force: true });

console.log("→ app.js (Passenger startup file)");
writeFileSync(
  path.join(out, "app.js"),
  `// Startup file for cPanel "Setup Node.js App". Loads .env if present (cPanel's environment
// variables work too), applies pending database migrations, then starts the Next.js server.
const fs = require("node:fs");
const path = require("node:path");
process.chdir(__dirname);
if (fs.existsSync(".env") && typeof process.loadEnvFile === "function") process.loadEnvFile(".env");
process.env.NODE_ENV = "production";
process.env.MIGRATIONS_DIR ??= path.join(__dirname, "drizzle");
process.env.STORAGE_DIR ??= path.join(__dirname, "..", "karma-thalo-storage");

import("./scripts/migrate.mjs")
  .catch((err) => {
    console.error("[startup] migrations failed:", err && err.message);
    process.exit(1);
  })
  .then(() => require("./server.js"));
`,
);
// Next's server looks for static files next to its own distDir name.
const server = path.join(out, "server.js");
if (!readFileSync(server, "utf8").includes(distDir)) console.warn(`! server.js doesn't mention ${distDir}; check static file paths`);

writeFileSync(
  path.join(out, "CPANEL-README.txt"),
  `कर्म थलो for cPanel
====================
1. cPanel → Setup Node.js App → Create Application
   Node.js version: 22 (or 20.9+) · Application mode: Production
   Application root: karma-thalo · Application URL: your domain · Startup file: app.js
2. Upload dist-cpanel.zip into that application root and extract it there.
3. Add the environment variables (in the app's page, or a .env file next to app.js):
   DATABASE_URL, BETTER_AUTH_URL, BETTER_AUTH_SECRET, CRON_SECRET, SMTP_* and MAIL_FROM.
4. Click Restart. Database migrations run on start.
5. cPanel → Cron Jobs, every minute:
   curl -fsS -H "Authorization: Bearer YOUR_CRON_SECRET" https://YOUR-DOMAIN/api/cron >/dev/null
Full guide: docs/deploy.md in the project.
`,
);

console.log("→ dist-cpanel.zip");
rmSync(path.join(root, "dist-cpanel.zip"), { force: true });
run("zip", ["-qr", path.join(root, "dist-cpanel.zip"), "."], {}, out);
console.log(`✓ dist-cpanel.zip ready (${(readFileSync(path.join(root, "dist-cpanel.zip")).length / 1048576).toFixed(1)} MB)`);
if (!existsSync(path.join(out, "node_modules/@img/sharp-linux-x64"))) console.warn("! sharp for Linux is missing: avatar uploads will fail on the server");
