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
      // Content-Security-Policy is per request (nonce): see proxy.ts.
      {
        source: "/:path*",
        headers: [
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value:
              "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
          },
          {
            key: "Strict-Transport-Security",
            value:
              "max-age=63072000; includeSubDomains",
          },
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin",
          },
        ],
      },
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
