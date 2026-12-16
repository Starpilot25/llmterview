import { test } from "node:test";
import assert from "node:assert/strict";
import { capResetAt, countsTowardToday } from "../lib/time";
import { turnForViewer } from "../lib/turnPrivacy";
import type { Turn } from "../lib/types";
import nextConfig from "../next.config";

const now = new Date("2026-12-16T18:20:00Z");
const ny = { dayKey: "2026-12-16", timezone: "America/New_York" };

test("changing the time zone doesn't free up the daily limit", () => {
  assert.equal(countsTowardToday(ny, "America/New_York", now), true);
  assert.equal(countsTowardToday(ny, "Pacific/Kiritimati", now), true); // already Dec 17 there
  assert.equal(countsTowardToday({ dayKey: "2026-12-17", timezone: "Pacific/Kiritimati" }, "America/New_York", now), true);
  // still Dec 15 in Pago Pago early on Dec 16 UTC
  const early = new Date("2026-12-16T09:00:00Z");
  assert.equal(countsTowardToday(ny, "Pacific/Pago_Pago", early), true);
});

test("the limit still resets at the user's own midnight", () => {
  assert.equal(capResetAt([ny], "America/New_York", now).toISOString(), "2026-12-17T05:00:00.000Z");
  assert.equal(countsTowardToday(ny, "America/New_York", new Date("2026-12-17T05:00:01Z")), false);
  assert.equal(capResetAt([], "America/New_York", now).toISOString(), "2026-12-17T05:00:00.000Z");
});

test("records without a usable time zone fall back to the day alone", () => {
  assert.equal(countsTowardToday({ dayKey: "2026-12-16", timezone: null }, "UTC", now), true);
  assert.equal(countsTowardToday({ dayKey: "2026-12-15", timezone: "Nowhere/Bad" }, "UTC", now), false);
});

test("team-only fields never reach a regular user's page", () => {
  const t: Turn = { id: "t00", order: 0, kind: "question", mainIndex: 0, text: "Q", createdAt: "", answerTranscript: "A", answerWords: [], tone: "abusive", toneEvidence: "x", injectionSignals: ["jailbreak"], loudness: null, toneNote: "Let's continue." };
  const own = turnForViewer(t, false);
  for (const k of ["tone", "toneEvidence", "injectionSignals", "loudness", "answerWords"]) assert.ok(!(k in own), k);
  assert.equal(own.answerTranscript, "A");
  assert.equal(own.toneNote, "Let's continue."); // the interviewer said this aloud
  assert.equal(turnForViewer(t, true).tone, "abusive");
});

test("the site's headers allow the camera self-view and the microphone", async () => {
  const policy = (await nextConfig.headers!())[0].headers.find((h) => h.key === "Permissions-Policy")!.value;
  assert.match(policy, /microphone=\(self\)/);
  assert.match(policy, /camera=\(self\)/);
});
