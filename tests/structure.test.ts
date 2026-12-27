import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanRecommendation, gradedStructures, overallStructure, readGrade, structureScore, STRUCTURES, STRUCTURE_IDS, type StructureId } from "../lib/structure";
import { questionsPrompt, reportPrompt } from "../lib/prompts";
import { assembleReport, buildReportInput, reportSummary, validateRawReport } from "../lib/report";
import { DEFAULT_SETTINGS, patchSettings, sanitizeSettings, SETTINGS_VERSION } from "../lib/settings";
import type { Turn } from "../lib/types";

const turn = (id: string, mainIndex: number, kind: Turn["kind"], text: string): Turn => ({
  id, order: Number(id.slice(1)), kind, mainIndex, text: "Q", createdAt: "", answerTranscript: text, answerLengthSec: 60, timeToStartSec: 1,
  answerWords: text.split(" ").map((w, k) => ({ w, start: k, end: k + 0.5 })),
});
const marks = (m: Record<string, string>) => ({ notGraded: null, parts: Object.entries(m).map(([part, mark]) => ({ part, mark, note: mark === "clear" ? null : "You left it vague." })) });
const fixes = [1, 1, 1].map((answerNumber) => ({ answerNumber, text: "Say the result sooner." }));

test("the setting is on for new accounts, and an old saved choice is reset once", () => {
  assert.deepEqual(sanitizeSettings(undefined), DEFAULT_SETTINGS);
  assert.equal(DEFAULT_SETTINGS.structureGrading, true);
  // Saved before the version existed: "off" may only mean another setting was saved
  const old = { defaultLength: "standard", focusMode: true, repeatFeedback: false, structureGrading: false };
  assert.deepEqual(sanitizeSettings(old), { ...DEFAULT_SETTINGS, defaultLength: "standard", focusMode: true, repeatFeedback: false });
});

test("turning the setting off after the reset sticks, whatever else is saved later", () => {
  const off = patchSettings({ structureGrading: false }, { structureGrading: false });
  assert.equal(off.structureGrading, false);
  assert.equal(off.version, SETTINGS_VERSION);
  assert.equal(sanitizeSettings(off).structureGrading, false);
  assert.equal(patchSettings(off, { focusMode: true }).structureGrading, false);
  assert.equal(patchSettings(off, { structureGrading: true }).structureGrading, true);
});

test("saving another setting completes the reset, and a request can't undo it", () => {
  assert.equal(patchSettings({ structureGrading: false }, { focusMode: true }).structureGrading, true);
  assert.equal(patchSettings(undefined, { version: 1, structureGrading: false }).structureGrading, false);
  assert.deepEqual(patchSettings(undefined, null), DEFAULT_SETTINGS);
});

test("a missing or unknown pick becomes STAR, with STAR's own reason", () => {
  assert.deepEqual(cleanRecommendation("soar", " You had to get past something. "), { id: "soar", why: "You had to get past something." });
  assert.deepEqual(cleanRecommendation("prep", "It suits opinions."), { id: "star", why: STRUCTURES.star.why });
  assert.deepEqual(cleanRecommendation(undefined, undefined), { id: "star", why: STRUCTURES.star.why });
  assert.equal(cleanRecommendation("soar", "See www.example.com").why, STRUCTURES.soar.why);
  assert.equal(cleanRecommendation("soar", "x".repeat(300)).why, STRUCTURES.soar.why);
});

test("every part counts equally: full, half or no credit", () => {
  assert.equal(structureScore(["clear", "clear", "clear", "clear"]), 100);
  assert.equal(structureScore(["clear", "partial", "partial", "clear"]), 75);
  assert.equal(structureScore(["clear", "clear", "clear", "clear", "missing"]), 80);
  assert.equal(structureScore(["missing", "missing", "missing", "missing"]), 0);
  assert.equal(structureScore([]), null);
});

test("a grade needs a mark for every part, unless there was no real answer", () => {
  const g = readGrade("star", marks({ Situation: "Clear", task: "partial", action: "clear", result: "missing" }));
  assert.equal(g.score, 63);
  assert.deepEqual(g.parts.map((p) => p.note), [null, "You left it vague.", null, "You left it vague."]);
  assert.throws(() => readGrade("star", marks({ situation: "clear", task: "clear", action: "clear" })), /Result/);
  assert.throws(() => readGrade("star", marks({ situation: "great", task: "clear", action: "clear", result: "clear" })), /Situation/);
  assert.throws(() => readGrade("star", undefined));
  assert.deepEqual(readGrade("star", { notGraded: "joke", parts: [] }), { id: "star", score: null, parts: [], notGraded: "joke" });
  assert.equal(readGrade("star", { notGraded: " Joke " }).notGraded, "joke");
  assert.equal(readGrade("star", { notGraded: "no_answer", parts: [] }).score, null);
  assert.equal(readGrade("star", { notGraded: "didn't know", parts: [] }).notGraded, "no_answer");
  assert.throws(() => readGrade("star", { notGraded: "none", parts: [] }));
  assert.throws(() => readGrade("star", { notGraded: "too weak", parts: [{ part: "situation", mark: "clear" }] })); // marks were started, so they must be complete
});

test("answers that aren't graded stay out of the average", () => {
  const g = (score: number | null) => ({ structure: { id: "star" as StructureId, score, parts: [], notGraded: score === null ? ("nonsense" as const) : null } });
  assert.deepEqual(overallStructure([g(50), g(null), g(100), {}]), { score: 75, graded: 2 });
  assert.deepEqual(overallStructure([g(0)]), { score: 0, graded: 1 });
  assert.deepEqual(overallStructure([g(null)]), { score: null, graded: 0 });
});

test("interviews are graded only if the setting was on when they started", () => {
  const structures = [{ id: "soar" as const, why: "w" }];
  assert.deepEqual(gradedStructures({ structureGrading: true, structures }), ["soar"]);
  assert.equal(gradedStructures({ structureGrading: false, structures }), null);
  assert.equal(gradedStructures({ structures }), null);
  assert.equal(gradedStructures({ structureGrading: true }), null);
});

test("on: the prompt asks for marks, and the report saves the grade and the average", () => {
  const turns = [turn("t00", 0, "question", "we shipped it"), turn("t01", 0, "followup", "it went well"), turn("t02", 2, "question", "I fixed the bug")];
  const groups = buildReportInput(["Q1", "Q2", "Q3"], turns, false, ["star", "star", "soar"]);
  assert.deepEqual(groups.map((g) => g.structure), ["star", "soar"]); // question 2 was skipped; question 3 keeps its own
  const p = reportPrompt(null, groups).user;
  assert.match(p, /Structure to grade: STAR\. Parts: situation/);
  assert.match(p, /Structure to grade: SOAR\. Parts: situation .*obstacle/);
  assert.match(p, /"structure":\{"notGraded":null/);
  JSON.parse(p.slice(p.lastIndexOf('{"answers"'))); // the example reply is valid JSON
  const raw = validateRawReport(groups)({
    answers: [
      { answerNumber: 1, note: "n", quote: "we shipped it", structure: marks({ situation: "clear", task: "clear", action: "clear", result: "clear" }) },
      { answerNumber: 3, note: "n", quote: "I fixed the bug", structure: marks({ situation: "missing", obstacle: "missing", action: "clear", result: "clear" }) },
    ],
    fixes,
  });
  const r = assembleReport("x", turns, groups, raw, { promptVersion: "p", model: "m" });
  assert.deepEqual(r.answers.map((a) => a.structure?.score), [100, 50]);
  assert.equal(reportSummary(r).structureScore, 75);
  assert.throws(() => validateRawReport(groups)({ answers: [{ answerNumber: 1, note: "n", quote: "we shipped it" }], fixes }), /structure mark/);
});

test("off: nothing is graded, even if the AI sends marks", () => {
  const turns = [turn("t00", 0, "question", "we shipped it")];
  const groups = buildReportInput(["Q1"], turns);
  const p = reportPrompt(null, groups).user;
  assert.doesNotMatch(p, /Structure to grade|notGraded/);
  assert.match(p, /don't measure answers against one/);
  JSON.parse(p.slice(p.lastIndexOf('{"answers"')));
  const raw = validateRawReport(groups)({ answers: [{ answerNumber: 1, note: "n", quote: "we shipped it", structure: marks({ situation: "clear" }) }], fixes });
  const r = assembleReport("x", turns, groups, raw, { promptVersion: "p", model: "m" });
  assert.equal(r.answers[0].structure, undefined);
  assert.equal(reportSummary(r).structureScore, null);
});

test("the question prompt offers every structure", () => {
  const p = questionsPrompt("Nurse", 3).user;
  for (const id of STRUCTURE_IDS) assert.ok(p.includes(`- ${id} (`));
});
