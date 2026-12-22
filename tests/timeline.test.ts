import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTimeline, findWords, sentences } from "../lib/timeline";
import { assembleReport, buildReportInput } from "../lib/report";
import { reportPrompt } from "../lib/prompts";
import { cleanRules, DEFAULT_RULES, departures, rulesLabel, rulesOf, SPEC_RULES, type InterviewRules } from "../lib/rules";
import type { Turn, TurnMeasures } from "../lib/types";

/** One word every half second; "[4]" is a 4-second gap. */
function say(s: string, from = 1) {
  let t = from;
  return s.split(" ").flatMap((w) => {
    const gap = /^\[(\d+)\]$/.exec(w);
    if (gap) {
      t += Number(gap[1]);
      return [];
    }
    t += 0.5;
    return [{ w, start: t - 0.5, end: t }];
  });
}
const opts = { hasMin: true, countHesitations: false };
const m = (x: Partial<TurnMeasures>) => ({ fillerBreakdown: {}, rambling: false, ramblingQuote: null, ...x }) as TurnMeasures;

test("a silence is long after 3 seconds in a sentence, or 5 between sentences", () => {
  const gaps = (s: string) => buildTimeline({ words: say(s), recordingSec: 40 }, opts).silences.length;
  assert.equal(gaps("we [2] shipped"), 0);
  assert.equal(gaps("we [3] shipped"), 1);
  assert.equal(gaps("shipped. [4] Then"), 0);
  assert.equal(gaps("shipped. [5] Then"), 1);
});

test("waiting to start is marked only when it's over the limit", () => {
  assert.deepEqual(buildTimeline({ words: say("we shipped", 9), recordingSec: 40 }, opts).silences, []);
  assert.deepEqual(buildTimeline({ words: say("we shipped", 14), recordingSec: 40 }, opts).silences, [{ start: 0, end: 14 }]);
});

test("fillers are marked where they were said", () => {
  const words = say("um we you know shipped hmm it");
  const at = (countHesitations: boolean) => buildTimeline({ words, recordingSec: 5 }, { ...opts, countHesitations }).fillers.map((f) => [f.name, f.start, f.end]);
  assert.deepEqual(at(false), [["um", 1, 1.5], ["you know", 2, 3]]);
  assert.deepEqual(at(true).map((f) => f[0]), ["um", "you know", "hmm"]);
});

test("an older report's \"like\" count is drawn only when it covers every \"like\"", () => {
  const words = say("I like it like really");
  const likes = (x: Partial<TurnMeasures>) => buildTimeline({ words, recordingSec: 5 }, { ...opts, measures: m(x) }).fillers.length;
  assert.equal(likes({ fillerBreakdown: { like: 1 } }), 0);
  assert.equal(likes({ fillerBreakdown: { like: 2 } }), 2);
  assert.equal(likes({ fillerBreakdown: { like: 1 }, likeAt: [3] }), 1);
  assert.equal(likes({}), 0);
});

test("a short answer leaves room up to the minimum, and the maximum shows only once passed", () => {
  const short = buildTimeline({ words: say("we shipped it"), recordingSec: 10 }, opts);
  assert.deepEqual([short.minAt, short.scaleSec, short.maxAt], [31, 31, null]);
  assert.equal(buildTimeline({ words: say("we shipped it"), recordingSec: 10 }, { ...opts, hasMin: false }).scaleSec, 10);
  assert.equal(buildTimeline({ words: say("we shipped it"), recordingSec: 150, limitSec: 180 }, opts).maxAt, 121);
  assert.equal(buildTimeline({ words: [], recordingSec: null }, opts).scaleSec, 1);
});

test("pace leaves out long silences and hesitation sounds", () => {
  assert.equal(buildTimeline({ words: say("a b c d e f um g h i j [4] k l"), recordingSec: 20 }, opts).wordsPerMin, 111); // 12 words in 6.5 s
  assert.equal(buildTimeline({ words: say("too short"), recordingSec: 20 }, opts).wordsPerMin, null);
});

test("quotes and sentences map to words", () => {
  const words = say("We shipped it. Then, we celebrated!");
  assert.deepEqual(findWords("then we", words), [3, 4]);
  assert.equal(findWords("we failed", words), null);
  assert.equal(findWords("", words), null);
  assert.deepEqual(sentences(words), [[0, 2], [3, 5]]);
  assert.deepEqual(sentences(say("no end here")), [[0, 2]]);
  assert.equal(buildTimeline({ words, recordingSec: 5 }, { ...opts, measures: m({ rambling: true, ramblingQuote: "not said" }) }).rambling, null);
});

test("the analyzer picks filler \"like\"s from a numbered list, and its time estimate is checked", () => {
  const words = say("I like it and like we shipped");
  const turns: Turn[] = [
    { id: "t00", order: 0, kind: "question", mainIndex: 0, text: "Q", createdAt: "", answerTranscript: words.map((w) => w.w).join(" "), answerWords: words, answerLengthSec: 20, timeToStartSec: 1 },
    { id: "t01", order: 1, kind: "followup", mainIndex: 0, text: "F", createdAt: "", answerTranscript: "yes we did", answerWords: say("yes we did"), answerLengthSec: 20, timeToStartSec: 1 },
  ];
  const groups = buildReportInput(["Q"], turns);
  assert.match(reportPrompt(null, groups).user, /1: I \*like\* it and like we\n2: I like it and \*like\* we shipped/);
  const run = (first: object, extra = {}) => assembleReport("x", turns, groups, { answers: [{ answerNumber: 1, note: "n", quote: "we shipped", turns: [{ turnId: "t00", ...first }] }], fixes: [] }, { promptVersion: "p", model: "m", ...extra }).answers[0].turns;
  const [a, b] = run({ likeFillers: [2, 9], typicalSec: 43 });
  assert.deepEqual([a.likeAt, a.fillerCount, a.typicalSec], [[4], 1, 45]);
  assert.equal(b.typicalSec, null);
  assert.deepEqual(run({ likeFillerCount: 1, typicalSec: 9000 }).map((t) => [t.fillerCount, t.typicalSec])[0], [1, null]);
  // Short follow-ups are flagged unless the team turned that off; main answers always are
  assert.deepEqual(run({}).map((t) => t.lengthFlagged), [true, true]);
  assert.deepEqual(run({}, { flagShortFollowups: false }).map((t) => t.lengthFlagged), [true, false]);
});

test("the short follow-up rule follows the spec by default, also for rules saved before it existed", () => {
  const { flagShortFollowups: _new, ...before } = DEFAULT_RULES;
  assert.equal(rulesOf({ rules: before as InterviewRules }).flagShortFollowups, true);
  assert.equal(rulesLabel(before as InterviewRules), "Default");
  assert.equal(cleanRules(before).flagShortFollowups, true);
  assert.equal(departures("flagShortFollowups", { ...SPEC_RULES, flagShortFollowups: false }).length, 1);
});
