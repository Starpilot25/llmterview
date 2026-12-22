/**
 * Spec D2: rerun the analyzer offline with a new prompt and compare the new report with the old one.
 *
 *   ANTHROPIC_API_KEY=... npx tsx scripts/rerun-report.ts <export.json> [prompt-module.ts] [--model claude-sonnet-5-5] [--limit 10]
 *
 * <export.json> is the file from Team view > Export interviews. The optional prompt module must export
 * `reportPrompt(targetRole, groups)` with the same shape as lib/prompts.ts (copy that file and edit it).
 * Writes exports/rerun-<timestamp>.json and prints a side-by-side summary.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import * as basePrompts from "../lib/prompts";
import { assembleReport, buildReportInput, validateRawReport } from "../lib/report";
import { rulesOf } from "../lib/rules";
import { gradedStructures } from "../lib/structure";
import type { Interview, Report, Turn } from "../lib/types";

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--") && a.endsWith(".json"));
  if (!file) throw new Error("Usage: rerun-report.ts <export.json> [prompt-module.ts] [--model id] [--limit n]");
  const promptFile = args.find((a) => /\.(ts|mjs|js)$/.test(a));
  const model = args.includes("--model") ? args[args.indexOf("--model") + 1] : "claude-sonnet-5-5";
  const limit = args.includes("--limit") ? Number(args[args.indexOf("--limit") + 1]) : Infinity;
  const prompts = promptFile ? await import(pathToFileURL(resolve(promptFile)).href) : basePrompts;
  const version = prompts.PROMPT_VERSIONS?.report ?? (promptFile ? `custom:${promptFile}` : basePrompts.PROMPT_VERSIONS.report);

  const data = JSON.parse(readFileSync(file, "utf8")) as { interviews: { interview: Interview; turns: Turn[]; report: Report | null }[] };
  const client = new Anthropic();
  const results = [];
  for (const item of data.interviews.filter((x) => x.report).slice(0, limit)) {
    const { interview, turns, report: old } = item;
    const { countHesitations, flagShortFollowups } = rulesOf(interview);
    const groups = buildReportInput(interview.plannedQuestions, turns, countHesitations, gradedStructures(interview));
    const p = prompts.reportPrompt(interview.targetRole, groups);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const res = await client.messages.create({ model, max_tokens: 16000, system: p.system, messages: [{ role: "user", content: p.user }], thinking: { type: "adaptive" }, output_config: { effort: "medium" } } as any);
      const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
      const fresh = assembleReport(interview.id, turns, groups, validateRawReport(groups)(json), { promptVersion: version, model, countHesitations, flagShortFollowups });
      results.push({ interviewId: interview.id, old, new: fresh });
      console.log(`\n=== ${interview.id} (${interview.targetRole ?? "no role"}) ===`);
      console.log(`OLD [${old!.promptVersion}]: ${old!.fixes.map((f) => f.text).join(" | ")}`);
      console.log(`NEW [${version}]: ${fresh.fixes.map((f) => f.text).join(" | ")}`);
      const flags = (r: Report) => r.answers.flatMap((a) => a.turns.filter((t) => t.rambling).map(() => "R")).length;
      console.log(`Rambling flags: old ${flags(old!)}, new ${flags(fresh)}`);
    } catch (e) {
      console.log(`✗ ${interview.id}: ${(e as Error).message}`);
      results.push({ interviewId: interview.id, old, error: (e as Error).message });
    }
  }
  mkdirSync("exports", { recursive: true });
  const out = `exports/rerun-${Date.now()}.json`;
  writeFileSync(out, JSON.stringify({ model, promptVersion: version, results }, null, 2));
  console.log(`\nWrote ${out}`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
