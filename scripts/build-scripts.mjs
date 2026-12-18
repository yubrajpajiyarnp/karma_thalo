// Bundles the runtime scripts (migrate, create-owner) into dependency-free .mjs files for the
// production image, which ships only Next's standalone server. Run: node scripts/build-scripts.mjs
import { build } from "esbuild";

await build({
  entryPoints: ["scripts/migrate.ts", "scripts/create-owner.ts"],
  outdir: "dist-scripts",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  outExtension: { ".js": ".mjs" },
  // Some bundled CommonJS packages call require(); give ESM output a working one.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: "info",
});
