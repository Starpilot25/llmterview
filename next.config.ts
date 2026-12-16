import type { NextConfig } from "next";
import { execSync } from "node:child_process";

// Captured once at build time so the Version page shows which commit this build came from.
// Render sets RENDER_GIT_COMMIT / RENDER_GIT_BRANCH; git fills in the message and commit time.
function git(args: string): string {
  try {
    return execSync(`git ${args}`, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "";
  }
}
const buildCommit = process.env.RENDER_GIT_COMMIT || git("rev-parse HEAD");
const buildInfo = {
  BUILD_COMMIT: buildCommit,
  BUILD_BRANCH: process.env.RENDER_GIT_BRANCH || git("rev-parse --abbrev-ref HEAD"),
  BUILD_MESSAGE: buildCommit ? git(`log -1 --format=%s ${buildCommit}`) : "",
  BUILD_COMMITTED_AT: buildCommit ? git(`log -1 --format=%cI ${buildCommit}`) : "",
  BUILD_TIME: new Date().toISOString(),
};

const nextConfig: NextConfig = {
  poweredByHeader: false,
  env: buildInfo,
  serverExternalPackages: ["firebase-admin"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "microphone=(self), camera=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
