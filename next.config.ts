import type { NextConfig } from "next";

// cacheComponents is off on purpose: see DECISIONS.md #2.
const nextConfig: NextConfig = {
  // The e2e server builds into its own folder so it can run next to `pnpm dev` (playwright.config.ts).
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  // Self-contained server bundle: the cPanel package is built from it (pnpm build:cpanel, docs/deploy.md).
  output: "standalone",
  // `pnpm dev` only: let phones and other computers on the local network open the dev server
  // (http://192.168.x.x:3000). Next blocks its dev scripts for any other host by default, so the
  // page never became interactive there. No effect on production builds.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.16.*.*", "172.17.*.*", "172.18.*.*", "172.19.*.*", "172.20.*.*", "172.21.*.*", "172.22.*.*", "172.23.*.*", "172.24.*.*", "172.25.*.*", "172.26.*.*", "172.27.*.*", "172.28.*.*", "172.29.*.*", "172.30.*.*", "172.31.*.*", "*.local"],
  // Storage and the mail outbox read paths from the environment, which makes the file tracer
  // pull in the whole project; none of this is needed at runtime.
  outputFileTracingExcludes: {
    "*": ["./src/**", "./e2e/**", "./docs/**", "./scripts/**", "./dist-*/**", "./storage/**", "./.mail-outbox*/**", "./.next-e2e/**", "./.next-prod/**", "./test-results/**", "./*.md", "./drizzle.config.ts", "./playwright.config.ts", "./vitest.config.mts", "./eslint.config.mjs"],
  },
  experimental: {
    // Uploads (bug screenshots, library files, whiteboard scenes) go through server actions.
    // Each file is still checked against MAX_UPLOAD_BYTES (10 MB) on the server. DECISIONS #23.
    serverActions: { bodySizeLimit: "25mb" },
    // Going back to a page opened in the last 30 s shows it instantly; actions that change data
    // still refresh it (revalidatePath).
    staleTimes: { dynamic: 30 },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
