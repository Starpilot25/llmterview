import { test } from "node:test";
import assert from "node:assert/strict";
import { allAnswered, changedRules, cleanRules, DEFAULT_RULES, departures, EARLIER_RULES, followupRange, RULE_KEYS, rulesLabel, rulesOf, SPEC_RULES } from "../lib/rules";
import { decideToneResponse, RESPECT_LINE, TONE_LINES, type Tone } from "../lib/tone";
import { followupPrompt, readFollowup } from "../lib/prompts";
import { closeWav, wavReader } from "../lib/client/pcm";

test("the spec set departs from nothing, and the default only over insults", () => {
  assert.deepEqual(RULE_KEYS.flatMap((k) => departures(k, SPEC_RULES)), []);
  assert.deepEqual(RULE_KEYS.filter((k) => departures(k, DEFAULT_RULES).length), ["endOnInsults"]);
  assert.deepEqual(departures("endOnInsults", DEFAULT_RULES), ["F1", "I7"]);
  assert.deepEqual(departures("followups", { ...SPEC_RULES, followups: "smart_0_1" }), ["I3"]);
  assert.deepEqual(changedRules(DEFAULT_RULES, SPEC_RULES), ["endOnInsults"]);
});

test("only known values are saved", () => {
  assert.deepEqual(cleanRules(undefined), DEFAULT_RULES);
  assert.deepEqual(cleanRules({ followups: "ten", comments: "yes", extra: 1 }), DEFAULT_RULES);
  assert.deepEqual(cleanRules({ comments: true }, SPEC_RULES), { ...SPEC_RULES, comments: true });
});

test("interviews from before the rules keep working as they did", () => {
  assert.deepEqual(rulesOf({}), EARLIER_RULES);
  assert.equal(rulesLabel(undefined), "Earlier version");
  assert.deepEqual([DEFAULT_RULES, SPEC_RULES, EARLIER_RULES].map(rulesLabel), ["Default", "Spec", "Custom"]);
});

test("with comments off, the interviewer says nothing about tone but still warns about insults", () => {
  for (const t of ["angry", "shouting", "nervous", "joking", "nonsense"] as Tone[]) assert.deepEqual(decideToneResponse(t, [], DEFAULT_RULES), { kind: "none" }, t);
  assert.deepEqual(decideToneResponse("abusive", [], DEFAULT_RULES), { kind: "line", line: TONE_LINES.abusive });
  assert.deepEqual(decideToneResponse("hateful", ["abusive"], DEFAULT_RULES), { kind: "end", why: "conduct" });
  assert.deepEqual(decideToneResponse("nonsense", ["nonsense", "nonsense"], DEFAULT_RULES), { kind: "none" });
});

test("the two ending rules work without comments, and insults never threaten an ending that won't come", () => {
  assert.deepEqual(decideToneResponse("nonsense", ["nonsense", "nonsense"], { ...SPEC_RULES, endOnEmpty: true }), { kind: "end", why: "nonsense" });
  assert.deepEqual(decideToneResponse("abusive", ["abusive"], SPEC_RULES), { kind: "none" });
  assert.deepEqual(decideToneResponse("abusive", ["abusive"], { ...SPEC_RULES, comments: true }), { kind: "line", line: RESPECT_LINE });
});

test("threats and self-harm end the interview under any rules", () => {
  for (const r of [SPEC_RULES, DEFAULT_RULES, EARLIER_RULES]) {
    assert.deepEqual(decideToneResponse("threatening", [], r), { kind: "end", why: "threat" });
    assert.deepEqual(decideToneResponse("self_harm", [], r), { kind: "end", why: "support" });
  }
});

test("an interview is complete once every question has its required follow-up", () => {
  const t = (mainIndex: number, kind: "question" | "followup", answerTranscript: string | null = "x") => ({ mainIndex, kind, answerTranscript });
  const one = [t(0, "question"), t(0, "followup"), t(1, "question"), t(1, "followup")];
  assert.equal(allAnswered(one, 2, SPEC_RULES), true);
  assert.equal(allAnswered(one, 3, SPEC_RULES), false);
  assert.equal(allAnswered([...one, t(1, "followup", null)], 2, SPEC_RULES), false); // a second one was asked
  assert.equal(allAnswered([t(0, "question"), t(1, "question")], 2, SPEC_RULES), false);
  assert.equal(allAnswered([t(0, "question"), t(1, "question")], 2, { ...SPEC_RULES, followups: "smart_0_1" }), true);
  assert.deepEqual(followupRange("smart_1_2"), { min: 1, max: 2 });
});

test("the prompt offers a choice only when a follow-up is optional", () => {
  const talk = [{ question: "Q1?", answer: "A1" }];
  assert.doesNotMatch(followupPrompt(null, talk).user, /"ask"/);
  assert.match(followupPrompt(null, talk, true).user, /"ask": true or false/);
  const second = followupPrompt(null, [...talk, { question: "Q2?", answer: "A2" }], true).user;
  assert.match(second, /SECOND follow-up/);
  assert.match(second, /You followed up: "Q2\?"/);
  assert.match(second, /"passedOver"/);
  assert.doesNotMatch(followupPrompt(null, talk, true).user, /"passedOver"/);
});

test("the model judges the answer before it writes the question", () => {
  const p = followupPrompt(null, [{ question: "Q1?", answer: "A1" }], true).user.split("Reply with JSON only")[1];
  const at = ["impossible", "missing", "ask", "refersTo", "followup"].map((k) => p.indexOf(`"${k}":`));
  assert.ok(at.every((n, i) => n > (at[i - 1] ?? -1)), at.join());
});

test("an optional follow-up needs a reason and is dropped if the last one was passed over", () => {
  const r = { impossible: "", missing: "the result", ask: true, refersTo: "x", followup: " How did it  end? " };
  assert.equal(readFollowup(r, true), "How did it end?");
  assert.equal(readFollowup({ ...r, missing: "" }, true), null);
  assert.equal(readFollowup({ ...r, missing: "None." }, true), null);
  assert.equal(readFollowup({ ...r, missing: "", impossible: "an hour's drive to Miami" }, true), "How did it end?");
  assert.equal(readFollowup({ ...r, passedOver: true }, true), null);
  assert.equal(readFollowup({ ...r, ask: false }, true), null);
  assert.equal(readFollowup({ followup: "How did it end?" }, false), "How did it end?"); // always asked
  assert.throws(() => readFollowup({ followup: "" }, false));
});

function wav(samples: number[], rate = 24000): Uint8Array {
  const b = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(b.buffer);
  v.setUint32(4, 0xffffffff, true);
  v.setUint32(24, rate, true);
  v.setUint32(40, 0xffffffff, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, s, true));
  return b;
}
function inPieces(bytes: Uint8Array, sizes: number[], rate: number): number[] {
  const read = wavReader(rate);
  const out: number[] = [];
  for (let o = 0, k = 0; o < bytes.length; k++) {
    const n = sizes[k % sizes.length];
    out.push(...read(bytes.slice(o, o + n)));
    o += n;
  }
  return out;
}

test("streamed speech sounds the same however the network cuts it up", () => {
  const samples = Array.from({ length: 2400 }, (_, i) => Math.round(12000 * Math.sin(i / 9)));
  for (const rate of [24000, 44100, 48000]) {
    const whole = inPieces(wav(samples), [1e6], rate);
    const cut = inPieces(wav(samples), [1, 7, 43, 100, 333], rate);
    assert.equal(cut.length, whole.length, `${rate}`);
    assert.ok(Math.abs(whole.length - (2400 * rate) / 24000) <= 2, `${rate}: ${whole.length}`);
    cut.forEach((x, i) => assert.ok(Math.abs(x - whole[i]) < 1e-3, `${rate} @${i}`));
  }
});

test("a finished clip gets its real length, so it can be replayed", () => {
  const b = wav([1, 2, 3]);
  const v = new DataView(closeWav([b.slice(0, 10), b.slice(10)]));
  assert.equal(v.getUint32(40, true), 6);
  assert.equal(v.getUint32(4, true), 42);
});
