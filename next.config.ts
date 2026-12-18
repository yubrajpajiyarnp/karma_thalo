import type { NextConfig } from "next";

// cacheComponents is off on purpose: see DECISIONS.md #2.
const nextConfig: NextConfig = {
  // The e2e server builds into its own folder so it can run next to `pnpm dev` (playwright.config.ts).
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  // Self-contained server bundle for the production Docker image (see Dockerfile, docs/deploy.md).
  output: "standalone",
  experimental: {
    // Uploads (bug screenshots, library files, whiteboard scenes) go through server actions.
    // Each file is still checked against MAX_UPLOAD_BYTES (10 MB) on the server. DECISIONS #23.
    serverActions: { bodySizeLimit: "25mb" },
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
