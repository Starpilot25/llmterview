// What build is running right now. Build values are inlined by next.config.ts at build time.
const startedAt = new Date().toISOString();

export type VersionInfo = {
  commit: string | null;
  shortCommit: string | null;
  branch: string | null;
  message: string | null;
  committedAt: string | null;
  builtAt: string | null;
  startedAt: string;
  repoUrl: string | null;
  commitUrl: string | null;
  host: string;
  node: string;
};

const REPO_URL = "https://github.com/Starpilot25/llmterview";

export function versionInfo(): VersionInfo {
  const commit = process.env.BUILD_COMMIT || process.env.RENDER_GIT_COMMIT || null;
  return {
    commit,
    shortCommit: commit ? commit.slice(0, 7) : null,
    branch: process.env.BUILD_BRANCH || process.env.RENDER_GIT_BRANCH || null,
    message: process.env.BUILD_MESSAGE || null,
    committedAt: process.env.BUILD_COMMITTED_AT || null,
    builtAt: process.env.BUILD_TIME || null,
    startedAt,
    repoUrl: REPO_URL,
    commitUrl: commit ? `${REPO_URL}/commit/${commit}` : null,
    host: process.env.RENDER ? "Render" : "Self-hosted",
    node: process.version,
  };
}
