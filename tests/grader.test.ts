import { test } from "node:test";
import assert from "node:assert/strict";
import { canSkipAudio, GRADER_EMAIL, GRADER_UID, isGraderUid, typedWords, TYPED_START_SEC, TYPED_WPM } from "../lib/grader";
import { countFillers, timing } from "../lib/measures";

test("only the fixed grader account is the grader", () => {
  assert.equal(isGraderUid(GRADER_UID), true);
  assert.equal(isGraderUid("g_12345"), false);
  assert.equal(isGraderUid(null), false);
  // .invalid can't be a real address, so it can never match a Team or Instructor email
  assert.match(GRADER_EMAIL, /\.invalid$/);
});

test("typed answers get speech-like timings, so the measures still work", () => {
  const text = "So um I led the migration and uh we shipped it a week early";
  const words = typedWords(text, 4);
  assert.equal(words.length, 14);
  assert.equal(words[0].start, 4); // time to start = time to the first keystroke
  const { timeToStartSec, answerLengthSec } = timing(words, words[words.length - 1].end + 0.5);
  assert.equal(timeToStartSec, 4);
  // 14 words at TYPED_WPM words per minute (plus the half-second pad after the last word)
  assert.ok(Math.abs((answerLengthSec ?? 0) - ((13 + 0.8) * 60) / TYPED_WPM - 0.5) < 0.2);
  assert.equal(countFillers(words).total, 2); // "um", "uh"
});

test("typed answers never get a slow start", () => {
  assert.ok(TYPED_START_SEC < 10); // the slow-start flag is over 10 seconds
});

test("only the test account can skip the question audio, and only while it plays", () => {
  assert.equal(canSkipAudio(true, "speaking"), true);
  for (const phase of ["gate", "loading", "listening", "processing", "ending", "failed", "error"]) {
    assert.equal(canSkipAudio(true, phase), false, phase);
  }
  assert.equal(canSkipAudio(false, "speaking"), false); // a voice user's time to start counts from the end of the audio
});
