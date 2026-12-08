import { execSync } from "node:child_process";
import type { NextConfig } from "next";

// One build ID shared by Next's own build and the service worker cache name.
// Stored in process.env so config re-evaluations (workers) agree.
function resolveBuildId() {
  if (process.env.APP_BUILD_ID) {
    return process.env.APP_BUILD_ID;
  }

  let id = process.env.VERCEL_GIT_COMMIT_SHA;

  if (!id) {
    try {
      id = execSync("git rev-parse HEAD", {
        stdio: ["ignore", "pipe", "ignore"],
      })
        .toString()
        .trim();
    } catch {
      id = Date.now().toString(36);
    }
  }

  process.env.APP_BUILD_ID = id.slice(0, 12);

  return process.env.APP_BUILD_ID;
}

const buildId = resolveBuildId();

const nextConfig: NextConfig = {
  generateBuildId: async () => buildId,

  env: {
    NEXT_PUBLIC_BUILD_ID: buildId,
  },

  experimental: {
    serverActions: {
      bodySizeLimit: "12mb",
    },
  },

  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
