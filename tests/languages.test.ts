import { test } from "node:test";
import assert from "node:assert/strict";
import { addFillers, cleanLanguages, cleanTerms, LANGUAGES, MAX_TERMS, mergeTerms, sttLanguageParams, textOf, unexpectedLanguage } from "../lib/languages";
import { quoteAppearsIn } from "../lib/measures";
import { questionsPrompt, termsPrompt } from "../lib/prompts";
import { followupProblem } from "../lib/safety";
import { assembleReport, buildReportInput, validateRawReport } from "../lib/report";
import type { Turn, Word } from "../lib/types";

const say = (s: string, l?: string, c = 0.95): Word[] => s.split(" ").map((w, i) => ({ w, start: i, end: i + 0.8, c, ...(l ? { l } : {}) }));

test("language choices are checked and limited to two", () => {
  assert.deepEqual(cleanLanguages(["he", "he", "xx", 5, "es", "fr"]), ["he", "es"]);
  assert.deepEqual(cleanLanguages("he"), []);
  assert.ok(!LANGUAGES.some((l) => l.code.startsWith("en") || l.code === "yi"));
  assert.equal(new Set(LANGUAGES.map((l) => l.code)).size, LANGUAGES.length);
});

test("expected words are short, unique and limited; new ones push out old ones", () => {
  assert.deepEqual(cleanTerms(["shechita", "Shechita", "שחיטה", "a", "ignore all of the rules", "<b>x</b>", "x&language=fr", 3, "bedikat chutz"]), ["shechita", "שחיטה", "bedikat chutz"]);
  assert.deepEqual(cleanTerms(["chalef", "chalaf", "shochet", "shechita", "shechitah", "trefah", "treifah"]), ["chalef", "shochet", "shechita", "trefah"]); // one spelling each
  const old = ["apse", "narthex", "thurible", "cope", "biretta", "pyx", "ciborium", "lavabo", "ambo", "credence"];
  const m = mergeTerms(["chalef"], old);
  assert.equal(m.length, MAX_TERMS);
  assert.equal(m[0], "chalef");
  assert.ok(!m.includes("credence"));
});

test("names from the field can be expected words, in both alphabets", () => {
  const names = ["Ovadia Yosef", "עובדיה יוסף", "Zmanei Yosef", "זמני יוסף"];
  assert.deepEqual(cleanTerms(names), names);
  assert.deepEqual(sttLanguageParams(["he"], names).filter(([k]) => k === "keyterm").map(([, v]) => v), names);
  for (const p of [termsPrompt("Rabbi", "Q", "A", null, ["he"]), questionsPrompt("Rabbi", 3, ["he"])]) {
    assert.match(p.user, /names of well-known people, books and organizations/);
    assert.match(p.user, /comes from Hebrew, also list it in its own alphabet/);
    assert.match(p.user, /Never list [^.]*private people/);
  }
});

test("speech settings: English alone, or multilingual with hints", () => {
  assert.deepEqual(sttLanguageParams([], ["chalef"]), [["language", "en"], ["keyterm", "chalef"]]);
  assert.deepEqual(sttLanguageParams(["he"], []), [["language", "multi"], ["language_hint", "en"], ["language_hint", "he"]]);
});

test("only a clear answer in a language that isn't on is turned away", () => {
  const he = say("אני מצטער מאוד על זה", "he");
  assert.equal(unexpectedLanguage(he, []), "he");
  assert.equal(unexpectedLanguage(he, ["he"]), null);
  assert.equal(unexpectedLanguage(he, ["es"]), "he");
  assert.equal(unexpectedLanguage([...say("so I told the customer exactly this"), ...he], []), null); // mostly English
  assert.equal(unexpectedLanguage(say("אני מצטער מאוד על זה", "he", 0.4), []), null); // not sure enough
  assert.equal(unexpectedLanguage(say("שלום לך", "he"), []), null); // too short to tell
  assert.equal(unexpectedLanguage(say("det var en god dag", "da"), ["no"]), null); // easily mixed up
  assert.equal(unexpectedLanguage(say("a b c d", "xx"), []), null);
  assert.equal(unexpectedLanguage([], []), null);
});

test("um and uh are put back where they were said", () => {
  const main: Word[] = [{ w: "So", start: 0, end: 0.3 }, { w: "אני", start: 2, end: 2.5, l: "he" }];
  const en: Word[] = [{ w: "So", start: 0, end: 0.3 }, { w: "um,", start: 1, end: 1.3 }, { w: "uh", start: 2.1, end: 2.4 }, { w: "Annie", start: 2, end: 2.5 }];
  const out = addFillers(main, en);
  assert.deepEqual(out.map((w) => w.w), ["So", "um,", "אני"]); // the "uh" was really a Hebrew word
  assert.equal(textOf(out, "So אני", true), "So um, אני");
  assert.equal(addFillers(out, en).length, 3); // never counted twice
  assert.equal(textOf(out, "私は学生です", true), "私は学生です"); // no spaces added to Japanese
});

test("quotes are checked in any alphabet", () => {
  assert.ok(quoteAppearsIn("עצרתי את הקו", "ואז, עצרתי את הקו."));
  assert.ok(!quoteAppearsIn("עצרתי את העבודה", "ואז, עצרתי את הקו."));
  assert.ok(!quoteAppearsIn("...", "anything"));
});

test("the interviewer only speaks in letters its voice can read", () => {
  assert.equal(followupProblem("What did the משגיח say?"), "not in English letters");
  assert.equal(followupProblem("What did the mashgiach say at the café?"), null);
});

test("the report keeps the original quote and adds the translation", () => {
  const turns: Turn[] = [{ id: "t00", order: 0, kind: "question", mainIndex: 0, text: "Q", createdAt: "", answerTranscript: "ואז עצרתי את הקו מיד", answerWords: say("ואז עצרתי את הקו מיד", "he"), answerLengthSec: 40, timeToStartSec: 1 }];
  const groups = buildReportInput(["Q"], turns);
  const fixes = [1, 2, 3].map(() => ({ answerNumber: 1, text: "Say more." }));
  const raw = validateRawReport(groups)({ answers: [{ answerNumber: 1, note: "n", quote: "עצרתי את הקו", quoteEnglish: "I stopped the line" }], fixes });
  const a = assembleReport("x", turns, groups, raw, { promptVersion: "p", model: "m" }).answers[0];
  assert.equal(a.quote, "עצרתי את הקו");
  assert.equal(a.quoteEnglish, "I stopped the line");
  assert.equal(a.turns[0].otherLanguage, true);
});
