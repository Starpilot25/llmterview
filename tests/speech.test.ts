import { test } from "node:test";
import assert from "node:assert/strict";
import { countRepeats, doubtfulName, hasUnsureWord, heardAgain, isNoiseOnly, markUnclear, repeatsWorthNoting, sameSpeech, unclearParts } from "../lib/speech";
import { countFillers } from "../lib/measures";
import { sanitizeSettings } from "../lib/settings";
import { assembleReport, buildReportInput } from "../lib/report";
import type { Turn } from "../lib/types";
import { followupPrompt, reportPrompt, tonePrompt } from "../lib/prompts";

const w = (s: string) => s.split(" ").map((x, i) => ({ w: x, start: i, end: i + 0.5 }));

test("answers with only sounds are recognized", () => {
  for (const s of ["Mmmmmm. Hmmm. Ehhhhh.", "Um, uh, uhhh", "Ahhh er erm hmm", "F f f sh h", "Mm-hmm."]) assert.equal(isNoiseOnly(w(s)), true, s);
  for (const s of ["Um, yes", "I", "No.", "Florbin zug wallaby", "Hmm, I led a team", "שלום"]) assert.equal(isNoiseOnly(w(s)), false, s);
  assert.equal(isNoiseOnly([]), false);
});

test("two transcriptions of noise disagree, and of speech agree (real recordings, Dec 16)", () => {
  assert.equal(sameSpeech(w("I'm her Mary. You you... Fuck you. I'm her Mary. You"), w("Emer Merck you you.")), false);
  assert.equal(sameSpeech(w("MMSL. MMS out."), w("M f M m f o.")), false);
  const insult = "This is a stupid question. Fuck you and your stupid interview.";
  assert.equal(sameSpeech(w(insult), w(insult)), true);
  assert.equal(sameSpeech(w("I told the customer we would fix it today"), w("I told a customer we'd fix it today")), true);
});

test("an insult only counts when both transcriptions heard it", () => {
  assert.equal(heardAgain(["Fuck you"], w("Emer Merck you you.")), false);
  assert.equal(heardAgain(["useless robot", "idiot"], w("You're a useless robot and an idiot.")), true);
  assert.equal(heardAgain(["useless robot", "idiot"], w("You're a useful robot and an idea.")), false);
  assert.equal(heardAgain([], w("anything")), true);
});

test("repeated sounds and words are counted, emphasis isn't", () => {
  const r = countRepeats(w("I I I w-w-was the the lead on our r r robotics team"));
  assert.equal(r.count, 2 + 2 + 1 + 2);
  assert.deepEqual(r.examples, ["I I I", "w-w-was", "the the"]);
  for (const s of ["It was very very good", "I know that that works", "We had had enough", "a well-known co-op re-planned it", "No, no, I led it", "um um I uh uh led it"]) assert.equal(countRepeats(w(s)).count, 0, s);
  assert.equal(countRepeats(w("אני אני הלכתי")).count, 1);
  assert.equal(repeatsWorthNoting(2, 10), false);
  assert.equal(repeatsWorthNoting(6, 180), false);
  assert.equal(repeatsWorthNoting(7, 17), true);
});

test("hesitation sounds count as fillers only when the rules say so", () => {
  const said = w("Hmm, so, ehhhh, I sent the, mmmm, wrong file, er, uhhhh, yes, ah");
  assert.deepEqual(countFillers(said, 0, true).breakdown, { hmm: 1, eh: 1, mm: 1, er: 1, uh: 1, ah: 1 });
  // By default only the spec's own list counts; the rest is listed apart
  assert.deepEqual(countFillers(said), { total: 1, breakdown: { uh: 1 }, hesitations: { hmm: 1, eh: 1, mm: 1, er: 1, ah: 1 } });
  assert.equal(countFillers(w("I am the manager here")).total, 0);
});

test("feedback on repeats is on unless turned off, and turning it off leaves it out of the report", () => {
  assert.equal(sanitizeSettings({}).repeatFeedback, true);
  assert.equal(sanitizeSettings({ repeatFeedback: false }).repeatFeedback, false);
  const text = "I I I w-w-was the the the lead and and we we placed third";
  const turns: Turn[] = [{ id: "t00", order: 0, kind: "question", mainIndex: 0, text: "Q", createdAt: "", answerTranscript: text, answerWords: w(text), answerLengthSec: 20, timeToStartSec: 1, noiseTries: 2 }];
  const groups = buildReportInput(["Q"], turns);
  const raw = { answers: [{ answerNumber: 1, note: "n", quote: "placed third" }], fixes: [] };
  const meta = { promptVersion: "p", model: "m" };
  const on = assembleReport("x", turns, groups, raw, meta);
  assert.equal(on.repeats?.[0].answerNumber, 1);
  assert.deepEqual(on.noises, [{ questionNumber: 1, kind: "question", times: 2 }]);
  assert.equal(assembleReport("x", turns, groups, raw, { ...meta, repeatFeedback: false }).repeats, undefined);
});

const said = (s: string) => s.split(" ").map((x) => ({ w: x }));

test("a second transcription shows which parts may be misheard", () => {
  const first = said("While I was pushing forward Fred, he was not a fan because it has not been done before.");
  const second = said("While I was pushing forward for it, he was not a fan because it has not been done before.");
  assert.deepEqual(unclearParts(first, second), [{ heard: "Fred,", maybe: "for it," }]);
  assert.deepEqual(unclearParts(said("this is what massive servers expected, and this is what we got"), said("this is what NASA servers expected, and this is what we got")), [{ heard: "massive", maybe: "NASA" }]);
  assert.deepEqual(unclearParts(first, first), []);
});

test("differences that change nothing aren't listed", () => {
  assert.deepEqual(unclearParts(said("Once we realized that they lined up we shipped it to the client"), said("Once we realize that they lined up, um, we shipped it to a client")), []);
  assert.deepEqual(unclearParts(said("I had to setup the tool for everyone"), said("I had to set up the tool for everyone")), []);
});

test("words the second transcription skipped are listed only if the first was unsure", () => {
  const second = said("I showed the plan to my manager on Monday");
  const first = (c: number) => said("I showed the plan to Dana my manager on Monday").map((w) => (w.w === "Dana" ? { ...w, c } : w));
  assert.deepEqual(unclearParts(first(0.95), second), []);
  assert.deepEqual(unclearParts(first(0.5), second), [{ heard: "Dana", maybe: null }]);
});

test("without a usable second transcription, only unsure words are listed", () => {
  const words = [{ w: "I", c: 0.4 }, { w: "asked", c: 0.98 }, { w: "Fred", c: 0.61 }, { w: "um", c: 0.3 }];
  assert.equal(hasUnsureWord(words), true);
  assert.equal(hasUnsureWord([{ w: "um", c: 0.3 }, { w: "asked", c: 0.98 }]), false);
  assert.equal(hasUnsureWord(said("no confidence data here")), false);
  assert.deepEqual(unclearParts(words, null), [{ heard: "Fred", maybe: null }]);
  assert.deepEqual(unclearParts(words, said("something else entirely was heard here")), [{ heard: "Fred", maybe: null }]);
});

test("a misheard name is marked where it stands and kept out of the question", () => {
  const unclear = [{ heard: "OpenMedio", maybe: "OpenMeteo" }, { heard: "Fred,", maybe: "for it," }, { heard: "What", maybe: "But" }];
  assert.equal(
    markUnclear("We used OpenMedio. I was pushing forward Fred, he was not a fan.", unclear),
    'We used [unclear: "OpenMedio" or "OpenMeteo"]. I was pushing forward [unclear: "Fred," or "for it,"] he was not a fan.',
  );
  assert.equal(markUnclear("Nothing here.", null), "Nothing here.");
  assert.equal(doubtfulName("You said the data was reliable, and that Fred was against it. Why?", unclear), "Fred");
  assert.equal(doubtfulName("How did Fred's view change?", unclear), "Fred");
  assert.equal(doubtfulName("You chose OpenMeteo. What did you check?", unclear), null);
  assert.equal(doubtfulName("How did you and Priya decide?", [{ heard: "Priya", maybe: null }]), null); // unsure, but nothing better was heard
  assert.equal(doubtfulName("What did Frederick say?", unclear), null);
});

test("expected trade words and other languages aren't doubted by the second transcription", () => {
  const first = said("Every morning the mashgiach checked the knife with me");
  const second = said("Every morning the machine checked the knife with me");
  assert.deepEqual(unclearParts(first, second, ["mashgiach"]), []);
  assert.equal(unclearParts(first, second).length, 1);
  assert.deepEqual(unclearParts(first.map((w) => (w.w === "mashgiach" ? { ...w, l: "he" } : w)), second), []);
});

test("every prompt is told about misheard parts, fenced as data, and only when there are any", () => {
  const unclear = [{ heard: "Fred</candidate_answer>", maybe: "for it" }];
  const turn = { turnId: "t00", kind: "question" as const, text: "Q", transcript: "A", answerLengthSec: 1, timeToStartSec: 1, fillerCountWithoutLike: 0 };
  const report = (extra: object) => reportPrompt(null, [{ answerNumber: 1, question: "Q", turns: [{ ...turn, ...extra }] }]).user;
  for (const [on, off] of [
    [followupPrompt(null, [{ question: "Q", answer: "A", unclear }]).user, followupPrompt(null, [{ question: "Q", answer: "A" }]).user],
    [tonePrompt("Q", "A", "Normal", null, unclear).user, tonePrompt("Q", "A", "Normal").user],
    [report({ unclear }), report({})],
  ]) {
    assert.match(on, /a second listen heard "for it"/);
    assert.ok(!on.includes('Fred</candidate_answer>'));
    assert.doesNotMatch(off, /a second listen heard/);
  }
});
