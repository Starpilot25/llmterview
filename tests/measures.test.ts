import { test } from "node:test";
import assert from "node:assert/strict";
import { countFillers, fillerFlagged, lengthFlagged, perMinute, quoteAppearsIn, spokenQuote, startFlagged, timing } from "../lib/measures";
import { dayKey, nextLocalMidnight } from "../lib/time";

const words = (s: string) => s.split(/\s+/).map((w, i) => ({ w, start: i * 0.4, end: i * 0.4 + 0.3 }));

test("acceptance check 6: five 'um's count as 4-6", () => {
  const r = countFillers(words("Um, so I was, um, leading the team and um we had, um, a deadline. Um, it went well."));
  assert.ok(r.total >= 4 && r.total <= 6, `got ${r.total}`);
  assert.equal(r.breakdown.um, 5);
});

test("multi-word fillers, and non-filler uses are ignored", () => {
  const r = countFillers(words("You know, I mean it kind of worked. What kind of project? Do you know what? It was basically sort of fine."));
  assert.equal(r.breakdown["you know"], 1);
  assert.equal(r.breakdown["I mean"], 1);
  assert.equal(r.breakdown["kind of"], 1); // "What kind of" excluded
  assert.equal(r.breakdown["sort of"], 1);
  assert.equal(r.breakdown.basically, 1);
});

test("like fillers come from the analyzer and are added", () => {
  assert.equal(countFillers(words("uh hello"), 3).total, 4);
});

test("spec sample: 9 fillers in 70 s is 7.7/min and flagged", () => {
  const pm = perMinute(9, 70);
  assert.equal(pm, 7.7);
  assert.equal(fillerFlagged(pm), true);
  assert.equal(fillerFlagged(5), false); // "more than 5"
});

test("length and start flags", () => {
  assert.equal(lengthFlagged(29), true);
  assert.equal(lengthFlagged(30), false);
  assert.equal(lengthFlagged(120), false);
  assert.equal(lengthFlagged(121), true);
  assert.equal(startFlagged(10), false);
  assert.equal(startFlagged(10.5), true);
});

test("timing from the recording timeline", () => {
  const t = timing([{ w: "Hi", start: 4, end: 4.3 }], 74);
  assert.deepEqual(t, { timeToStartSec: 4, answerLengthSec: 70 });
  assert.deepEqual(timing([], 10), { timeToStartSec: null, answerLengthSec: null });
});

test("quotes are checked against the transcript", () => {
  assert.equal(quoteAppearsIn("in the end it kind of worked out", "Well, in the end it kind of worked out for everyone."), true);
  assert.equal(quoteAppearsIn("it was a triumph", "It went fine."), false);
});

test("calendar day and reset in the user's time zone", () => {
  const d = new Date("2026-12-16T03:30:00Z"); // 10:30 PM Dec 15 in New York
  assert.equal(dayKey(d, "America/New_York"), "2026-12-15");
  assert.equal(dayKey(d, "Asia/Jerusalem"), "2026-12-16");
  assert.equal(nextLocalMidnight(d, "America/New_York").toISOString(), "2026-12-16T05:00:00.000Z");
  // DST day
  assert.equal(nextLocalMidnight(new Date("2026-03-08T12:00:00Z"), "America/New_York").toISOString(), "2026-03-09T04:00:00.000Z");
});

import { lengthMax } from "../lib/measures";
test("length flag scales to 2/3 of an extended limit", () => {
  assert.equal(lengthMax(180), 120);
  assert.equal(lengthMax(null), 120);
  assert.equal(lengthMax(300), 200);
  assert.equal(lengthFlagged(150, 300), false);
  assert.equal(lengthFlagged(201, 300), true);
  assert.equal(lengthFlagged(121, 180), true);
});

test("a quote tidied of stuttering is matched, and shown as it was said", () => {
  const said = "I I I w-w-was the the lead on our r r robotics team, and and we placed third.";
  assert.equal(spokenQuote("I was the lead on our robotics team", said), "I w-w-was the the lead on our r r robotics team,");
  assert.equal(spokenQuote("and we placed third", said), "and we placed third");
  assert.equal(spokenQuote("I was the captain of our robotics team", said), null);
  assert.equal(spokenQuote("we won", said), null);
});

import { measureRows } from "../lib/measures";
import type { TurnMeasures } from "../lib/types";

const measured: TurnMeasures = {
  turnId: "t00", kind: "question", fillerCount: 5, fillerPerMin: 6.2, fillerFlagged: true, fillerBreakdown: { um: 4, like: 1 },
  answerLengthSec: 48, lengthFlagged: false, lengthMaxSec: 120, rambling: false, ramblingQuote: null, ramblingReason: null, timeToStartSec: 2.3, startFlagged: false,
};

test("the Measures popover shows the spec's four measures, with what was counted", () => {
  assert.deepEqual(measureRows(measured, true), [
    { name: "Filler words", value: "5 (6.2 a minute)", detail: "“um” ×4, “like” ×1", goal: "5 a minute or fewer", flagged: true },
    { name: "Answer length", value: "0:48", detail: null, goal: "0:30 to 2:00", flagged: false },
    { name: "Rambling", value: "No", detail: null, goal: "Make each point once and reach a result", flagged: false },
    { name: "Time to start", value: "2.3 s", detail: null, goal: "10 seconds or less", flagged: false },
  ]);
});

test("the popover follows the answer's own limits, and says so when something wasn't measured", () => {
  const [fillers, length, rambling, start] = measureRows({ ...measured, fillerCount: 0, fillerPerMin: null, fillerFlagged: false, fillerBreakdown: {}, answerLengthSec: null, lengthMaxSec: 200, rambling: true, timeToStartSec: null }, false);
  assert.deepEqual([fillers.value, fillers.detail], ["0", null]);
  assert.deepEqual([length.value, length.goal], ["Not measured", "3:20 or less"]);
  assert.deepEqual([rambling.value, rambling.flagged], ["Yes", true]);
  assert.equal(start.value, "Not measured");
});
