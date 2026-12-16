import { test } from "node:test";
import assert from "node:assert/strict";
import { countRepeats, heardAgain, isNoiseOnly, repeatsWorthNoting, sameSpeech } from "../lib/speech";
import { countFillers } from "../lib/measures";
import { sanitizeSettings } from "../lib/settings";
import { assembleReport, buildReportInput } from "../lib/report";
import type { Turn } from "../lib/types";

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
