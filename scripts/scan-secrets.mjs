// Acceptance check 14: search the repository for keys. Run: npm run scan-secrets
// (Also run it against the built client bundle: node scripts/scan-secrets.mjs .next/static)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? ".";
const skip = new Set(["node_modules", ".git", ".next", ".vercel"]);
if (process.argv[2]) skip.delete(".next");
const patterns = [
  [/sk-ant-[A-Za-z0-9_-]{20,}/, "Anthropic key"],
  [/AIza[0-9A-Za-z_-]{35}/, "Google/Firebase API key"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----(\\n|\s)+[A-Za-z0-9+\/=]{40,}/, "Private key"],
  [/GOCSPX-[A-Za-z0-9_-]{20,}/, "Google OAuth client secret"],
  [/\b[0-9a-f]{40}\b(?=.*deepgram)/i, "Deepgram key"],
  [/(DEEPGRAM_API_KEY|ANTHROPIC_API_KEY|GOOGLE_CLIENT_SECRET|SESSION_SECRET|FIREBASE_PRIVATE_KEY)[ \t]*=[ \t]*["']?[A-Za-z0-9_\-+/]{16,}/, "Secret assigned in file"],
];
let hits = 0;
function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (skip.has(name) || name === ".env.local" || name === ".env") continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else if (st.size < 5_000_000) {
      const text = readFileSync(p, "utf8");
      for (const [re, label] of patterns) {
        if (re.test(text)) {
          hits++;
          console.log(`✗ ${label} in ${p}`);
        }
      }
    }
  }
}
walk(root);
if (hits) {
  console.log(`${hits} possible secret(s) found.`);
  process.exit(1);
}
console.log("✓ No keys or secrets found.");
