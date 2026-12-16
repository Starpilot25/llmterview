import { test } from "node:test";
import assert from "node:assert/strict";
import { brokenByAi, type CallOutcome } from "../lib/refund";

let n = 0;
const call = (step: CallOutcome["step"], error: string | null = null, model = "m"): CallOutcome => ({ step, error, model, createdAt: new Date(1e12 + n++ * 1000).toISOString() });

test("refunds when the AI call the interview was waiting on failed", () => {
  assert.equal(brokenByAi([call("question", "timeout"), call("question", "timeout")]), true);
  assert.equal(brokenByAi([call("question"), call("speech"), call("transcription"), call("follow-up", "529 overloaded"), call("tone"), call("follow-up", "timeout"), call("tone")]), true);
  assert.equal(brokenByAi([call("question"), call("speech", "Deepgram 503: x"), call("speech", "timeout")]), true);
});

test("no refund for an error that a retry fixed, or that the interview didn't depend on", () => {
  assert.equal(brokenByAi([]), false);
  assert.equal(brokenByAi([call("question", "timeout"), call("question"), call("speech")]), false);
  assert.equal(brokenByAi([call("question"), call("speech"), call("transcription"), call("tone", "timeout"), call("follow-up"), call("speech")]), false);
  assert.equal(brokenByAi([call("question"), call("speech"), call("rephrase", "timeout"), call("speech")]), false);
});

test("no refund when the recording itself was unusable", () => {
  const bad = "Deepgram 400: corrupt or unsupported data";
  assert.equal(brokenByAi([call("question"), call("speech"), call("transcription", bad), call("transcription", bad)]), false);
  assert.equal(brokenByAi([call("speech"), call("transcription", "Deepgram 500: x"), call("transcription", "timeout")]), true);
});

test("cost rows and safety notes don't hide a failure, and order in the list doesn't matter", () => {
  const rows = [call("transcription", "timeout"), call("transcription", null, "nova-3 (live streaming)"), call("transcription", "timeout"), call("follow-up", null, "safety check")];
  assert.equal(brokenByAi(rows), true);
  assert.equal(brokenByAi([...rows].reverse()), true);
});
