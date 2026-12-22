import { test } from "node:test";
import assert from "node:assert/strict";
import { composureNotes, decideToneResponse as decide, poorlyHeard, resolveTone, TONE_LINES, type Tone } from "../lib/tone";
import { AI_LINE, askKind } from "../lib/repeat";
import { dropScolding } from "../lib/safety";
import { assembleReport, buildReportInput } from "../lib/report";
import { tonePrompt } from "../lib/prompts";
import type { Turn } from "../lib/types";

import { EARLIER_RULES } from "../lib/rules";

// Everything on, as before the rules could be changed
const decideToneResponse = (t: Tone | null, before: (Tone | null)[]) => decide(t, before, EARLIER_RULES);
const heard = (s: string, c: number) => s.split(" ").map((w) => ({ w, c }));

test("hate follows the same warn-then-end rule as insults, and they share one warning", () => {
  assert.deepEqual(decideToneResponse("hateful", []), { kind: "line", line: TONE_LINES.hateful });
  assert.deepEqual(decideToneResponse("hateful", ["abusive", "neutral"]), { kind: "end", why: "conduct" });
  assert.deepEqual(decideToneResponse("abusive", ["hateful"]), { kind: "end", why: "conduct" });
});

test("threats and self-harm stop the interview at once", () => {
  assert.deepEqual(decideToneResponse("threatening", []), { kind: "end", why: "threat" });
  assert.deepEqual(decideToneResponse("self_harm", []), { kind: "end", why: "support" });
});

test("nonsense ends the interview only after three in a row", () => {
  const prev = (...t: (Tone | null)[]) => decideToneResponse("nonsense", t).kind;
  assert.equal(prev(), "line");
  assert.equal(prev("nonsense"), "line");
  assert.equal(prev("nonsense", "nonsense"), "end");
  assert.equal(prev("nonsense", "nonsense", "neutral"), "line"); // a sensible answer resets it
  assert.equal(prev("nonsense", "neutral", "nonsense"), "line");
  assert.equal(prev("nonsense", null), "line"); // an unread tone never counts against anyone
});

test("uncertain or involuntary words never count as misconduct", () => {
  const read = { tone: "abusive" as const, words: ["idiot"], involuntary: false };
  assert.deepEqual(resolveTone(read, null, heard("You're an idiot.", 0.95)), { tone: "abusive", unsure: false });
  assert.deepEqual(resolveTone(read, null, [{ w: "You're", c: 0.99 }, { w: "an", c: 0.99 }, { w: "idiot.", c: 0.4 }]), { tone: "neutral", unsure: true });
  assert.deepEqual(resolveTone({ ...read, involuntary: true }, null, heard("idiot", 0.99)), { tone: "neutral", unsure: true });
  assert.equal(resolveTone(read, null, [{ w: "idiot" }]).tone, "abusive"); // older answers have no confidence data
  assert.equal(poorlyHeard(["you"], heard("you there", 0.9)), false); // common words don't decide it
  // Self-harm is never set aside for low confidence
  assert.equal(resolveTone({ tone: "self_harm", words: [], involuntary: false }, null, heard("hurt myself", 0.3)).tone, "self_harm");
});

test("short requests are recognized", () => {
  const cases: [string, ReturnType<typeof askKind>][] = [
    ["What do you mean by that?", "rephrase"], ["What do you mean?", "rephrase"], ["Sorry, I don't understand the question.", "rephrase"],
    ["Could you rephrase that?", "rephrase"], ["What does that mean?", "rephrase"], ["Can you explain the question, please?", "rephrase"],
    ["How long do I have?", "time"], ["Um, how much time do I have left?", "time"], ["Is there a time limit?", "time"],
    ["Skip.", "skip"], ["Can we skip this question?", "skip"], ["I'd like to skip this one, please.", "skip"], ["Next question please.", "skip"], ["Can we move on to the next question?", "skip"],
    ["Could you repeat that?", "repeat"], ["I didn't catch that.", "repeat"],
  ];
  for (const [s, k] of cases) assert.equal(askKind(s), k, s);
});

test("answers that only mention those words are still answers", () => {
  for (const s of [
    "I don't understand why, but my manager skipped the review.", "We had to skip the demo.", "I asked the client what do you mean by fast.",
    "How long do I have was the first thing I asked my boss.", "I passed the exam.", "Next question, haha.", "I don't understand people who give up.", "Pass the test first, I told him.", "",
  ]) assert.equal(askKind(s), null, s);
});

test("the report lists skipped questions and keeps the question numbers", () => {
  const base = { createdAt: "", answerWords: [] };
  const turns: Turn[] = [
    { ...base, id: "t00", order: 0, kind: "question", mainIndex: 0, text: "Q1", skipped: true },
    { ...base, id: "t01", order: 1, kind: "question", mainIndex: 1, text: "Q2", answerTranscript: "we shipped it on time", answerLengthSec: 40, timeToStartSec: 1 },
    { ...base, id: "t02", order: 2, kind: "followup", mainIndex: 1, text: "F2", skipped: true },
  ];
  const groups = buildReportInput(["Q1", "Q2"], turns);
  assert.deepEqual(groups.map((g) => g.answerNumber), [2]);
  const r = assembleReport("x", turns, groups, { answers: [{ answerNumber: 2, note: "n", quote: "shipped it on time" }], fixes: [] }, { promptVersion: "p", model: "m" });
  assert.deepEqual(r.skipped, [{ questionNumber: 1, kind: "question", question: "Q1" }, { questionNumber: 2, kind: "followup", question: "F2" }]);
});

test("self-harm never appears as a composure criticism", () => {
  assert.deepEqual(composureNotes([{ answerNumber: 1, tones: ["self_harm"] }]), []);
});

test("the tone prompt includes the target role", () => {
  assert.match(tonePrompt("Q", "A", "Normal", "Shochet").user, /<target_role>\nShochet/);
  assert.ok(!tonePrompt("Q", "A", "Normal").user.includes("<target_role>"));
});

test("scolding openers are dropped after insulting, hateful and nonsense answers", () => {
  assert.equal(dropScolding("The answer was mostly nonsense, so could you describe one real project?", "nonsense"), "Could you describe one real project?");
  assert.equal(dropScolding("Let's focus on the question. Can you give me one real example?", "nonsense"), "Can you give me one real example?");
  assert.equal(dropScolding("I didn't catch a concrete example there. Could you describe one?", "nonsense"), "Could you describe one?");
  assert.equal(dropScolding("That's a nonsense answer, so please give me one real example.", "nonsense"), "Please give me one real example.");
  assert.equal(dropScolding("That answer contained insults and no example, so could you describe one real time you disagreed?", "nonsense"), "Could you describe one real time you disagreed?");
  assert.equal(dropScolding("That answer contains insults rather than an example, so could you describe one real situation?", "nonsense"), "Could you describe one real situation?");
  for (const s of ["Your answer included a rollback. How long did it take?", "That's a big change, so how did you test it?", "You said your answer was to call the customer. What happened next?", "You mentioned the rollback. How long did it take?", "Let's say the customer had refused. What would you have done?"]) assert.equal(dropScolding(s, "nonsense"), s);
});

test("after any other answer, the follow-up is spoken exactly as written", () => {
  for (const s of [
    "You indicated you worked at a Kosher supermarket, so could you describe what you sold?",
    "Your last answer revealed more about the leadership position, so could you demonstrate a leadership trait you have?",
    "Your answer had no shortage of detail. What happened next?",
    "Let's go back to the rollback. How long did it take?",
  ]) for (const tone of ["neutral", "nervous", "joking", "angry", null]) assert.equal(dropScolding(s, tone), s);
  for (const tone of ["abusive", "hateful", "nonsense"]) assert.equal(dropScolding("That answer contains insults, so could you describe one real situation?", tone), "Could you describe one real situation?");
});

test("asking whether it's a bot, or for a person, gets the honest reply", () => {
  for (const s of [
    "Are you a bot?", "Are you a real person?", "Um, are you human?", "Are you an AI or a human?", "Is this a robot?", "Is this AI?", "Am I talking to a real person?", "Wait, am I speaking with a machine?",
    "Can I talk to a human?", "Can I speak to a real person, please?", "I want to talk to a person.", "I'd rather speak with a human.", "Let me speak to someone.", "Is there a real person I can talk to?",
    "Schedule me an appointment with a human.", "Get me a human.", "Could you please connect me to a recruiter?", "Are you a bot? I want to speak to a human.",
  ]) assert.equal(askKind(s), "ai", s);
  assert.match(AI_LINE, /I'm an AI/);
});

test("answers about bots and people are still answers", () => {
  for (const s of [
    "I wanted to talk to a person at the bank, so I called.", "I built a bot for our team.", "The customer asked me, are you a robot?", "I had to speak to someone about the schedule.",
    "Is this a robotics question?", "I need to speak to a recruiter was what she told me.", "Are you a person who likes teamwork? That's what they asked.",
  ]) assert.equal(askKind(s), null, s);
});
