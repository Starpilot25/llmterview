import { test } from "node:test";
import assert from "node:assert/strict";
import { baselineFrom, combineTone, composureNotes, decideToneResponse as decide, RESPECT_LINE, summarizeLoudness, TONE_LINES, type Tone } from "../lib/tone";
import { spokenIntro } from "../lib/turnLabels";

import { EARLIER_RULES } from "../lib/rules";

// Everything on, as before the rules could be changed
const decideToneResponse = (t: Tone | null, before: (Tone | null)[]) => decide(t, before, EARLIER_RULES);
const frames = (db: number, sec: number) => Array(Math.round(sec / 0.05)).fill(db);

test("shouting needs sustained loudness well above the candidate's own level", () => {
  const base = baselineFrom([...frames(-30, 3), ...frames(-80, 2)])!;
  assert.equal(base, -30);
  assert.equal(summarizeLoudness([...frames(-30, 10), ...frames(-18, 3)], base).shouting, true);
  assert.equal(summarizeLoudness([...frames(-30, 10), ...frames(-18, 1)], base).shouting, false); // a brief burst
  assert.equal(summarizeLoudness(frames(-25, 20), base).shouting, false); // a bit louder throughout
  assert.equal(summarizeLoudness(frames(-12, 5), null).shouting, false); // no baseline: only near-clipping counts
  assert.equal(summarizeLoudness(frames(-2, 5), null).shouting, true);
  assert.equal(baselineFrom(frames(-80, 5)), null); // silence: no baseline
});

test("loud but polite is never flagged; loud and angry becomes shouting", () => {
  assert.equal(combineTone("neutral", { voicedSec: 10, medianDb: -15, p90Db: -10, baselineDb: -30, loudSec: 8, shouting: true }), "neutral");
  assert.equal(combineTone("angry", { voicedSec: 10, medianDb: -15, p90Db: -10, baselineDb: -30, loudSec: 8, shouting: true }), "shouting");
  assert.equal(combineTone("angry", null), "angry");
});

test("responses: abusive warns once then ends; gentle lines don't nag; nonsense is addressed every time", () => {
  assert.deepEqual(decideToneResponse("neutral", []), { kind: "none" });
  assert.deepEqual(decideToneResponse("abusive", []), { kind: "line", line: TONE_LINES.abusive });
  assert.deepEqual(decideToneResponse("abusive", ["neutral", "abusive"]), { kind: "end", why: "conduct" });
  assert.deepEqual(decideToneResponse("nervous", ["nervous", "nervous"]), { kind: "none" });
  assert.deepEqual(decideToneResponse("nonsense", ["nonsense"]), { kind: "line", line: TONE_LINES.nonsense });
  assert.deepEqual(decideToneResponse("shouting", []), { kind: "line", line: TONE_LINES.shouting });
});

test("every spoken intro reads as complete, coherent sentences", () => {
  const notes = [null, RESPECT_LINE, ...Object.values(TONE_LINES)];
  for (const note of notes)
    for (const kind of ["question", "followup"] as const)
      for (const mi of [0, 1, 2]) {
        for (const nth of kind === "followup" ? [1, 2] : [1]) {
        const s = spokenIntro(note, kind, mi, 3, nth);
        const sentences = s.match(/[^.!?]+[.!?]/g) ?? [];
        assert.equal(sentences.join("").length, s.length, `unterminated text: ${s}`);
        for (const x of sentences) assert.match(x.trim(), /^[A-Z]/, `sentence must start with a capital: ${s}`);
        // "that" right after a tone line would point at the tone line, not the answer
        if (note) assert.ok(!/follow-up on that/.test(s), s);
        assert.ok(!/\s{2,}/.test(s), s);
        }
      }
});

test("composure notes come from detected tones, strongest first", () => {
  const n = composureNotes([
    { answerNumber: 1, tones: ["neutral", null] },
    { answerNumber: 2, tones: ["nervous", "shouting"] as Tone[], loudSec: 4 },
    { answerNumber: 3, tones: ["nonsense"] as Tone[] },
  ]);
  assert.deepEqual(n.map((x) => [x.answerNumber, x.tone]), [[2, "shouting"], [3, "nonsense"]]);
  assert.match(n[0].text, /raised your voice in answer 2/);
});
