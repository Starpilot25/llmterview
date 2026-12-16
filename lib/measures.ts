// Deterministic measures from the spec's measure table. Pure functions, unit-tested in tests/measures.test.ts.
import type { Word } from "./types";

export const FILLER_FLAG_PER_MIN = 5; // flagged when MORE than 5 per minute
export const LENGTH_MIN_SEC = 30;
export const LENGTH_MAX_SEC = 120;
export const START_MAX_SEC = 10;

const norm = (w: string) =>
  w
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z'-]/g, "");

const SINGLE: Record<string, string> = {
  um: "um",
  umm: "um",
  ummm: "um",
  uh: "uh",
  uhh: "uh",
  uhhh: "uh",
  basically: "basically",
};
/** Hesitation sounds, however long they were held. Counted only when the speech service writes them down, which it often doesn't. */
const SOUNDS: [RegExp, string][] = [[/^h+m+$/, "hmm"], [/^m{2,}$/, "mm"], [/^e+h+$/, "eh"], [/^e+r+m*$/, "er"], [/^a+h+$/, "ah"], [/^u+m+$/, "um"], [/^u+h+m*$/, "uh"]];

// "kind of" / "sort of" are fillers in "it kind of worked" but not in "what kind of project".
const NOT_FILLER_BEFORE_KIND = new Set([
  "what", "which", "this", "that", "these", "those", "the", "a", "an", "any", "some", "every",
  "each", "same", "other", "another", "different", "certain", "one", "two", "all", "many", "no",
  "first", "best", "right", "wrong", "new", "only", "my", "your", "our", "their", "his", "her",
]);

/**
 * Counts the spec's filler words in a transcript. "like" (as filler) needs judgement, so it is
 * passed in separately (counted by the analyzer) and added on top.
 */
export function countFillers(words: Pick<Word, "w">[], likeFillerCount = 0) {
  const t = words.map((x) => norm(x.w)).filter(Boolean);
  const breakdown: Record<string, number> = {};
  const add = (k: string) => (breakdown[k] = (breakdown[k] ?? 0) + 1);

  for (let i = 0; i < t.length; i++) {
    const a = t[i];
    const b = t[i + 1];
    const sound = SINGLE[a] ?? SOUNDS.find(([re]) => re.test(a))?.[1];
    if (sound) {
      add(sound);
      continue;
    }
    if (a === "you" && b === "know") {
      // "you know what I did" / "do you know" are questions, not fillers
      const prev = t[i - 1];
      const next = t[i + 2];
      if (prev !== "do" && prev !== "did" && prev !== "don't" && next !== "what" && next !== "how") {
        add("you know");
        i++;
      }
      continue;
    }
    if (a === "i" && b === "mean") {
      add("I mean");
      i++;
      continue;
    }
    if ((a === "kind" || a === "sort") && b === "of") {
      const prev = t[i - 1];
      if (!prev || !NOT_FILLER_BEFORE_KIND.has(prev)) {
        add(`${a} of`);
        i++;
      }
      continue;
    }
  }
  if (likeFillerCount > 0) breakdown["like"] = likeFillerCount;
  const total = Object.values(breakdown).reduce((s, n) => s + n, 0);
  return { total, breakdown };
}

export function perMinute(count: number, seconds: number | null | undefined): number | null {
  if (!seconds || seconds <= 0) return null;
  return Math.round((count / (seconds / 60)) * 10) / 10;
}

export function fillerFlagged(perMin: number | null) {
  return perMin !== null && perMin > FILLER_FLAG_PER_MIN;
}

/** Upper bound for "Answer length": 2/3 of the answer's time limit, which is the spec's 2:00 at the default 3:00. */
export function lengthMax(limitSec: number | null | undefined) {
  if (!limitSec || limitSec <= 180) return LENGTH_MAX_SEC;
  return Math.round((limitSec * 2) / 3);
}

export function lengthFlagged(sec: number | null | undefined, limitSec?: number | null) {
  if (sec === null || sec === undefined) return false;
  return sec < LENGTH_MIN_SEC || sec > lengthMax(limitSec);
}

export function startFlagged(sec: number | null | undefined) {
  if (sec === null || sec === undefined) return false;
  return sec > START_MAX_SEC;
}

/**
 * Timing from the answer recording. The recording starts the moment the question finishes
 * playing, and stops at Done answering.
 *  - time to start = first word's start
 *  - answer length = recording length - first word's start
 */
export function timing(words: Word[], recordingSec: number) {
  if (!words.length) return { timeToStartSec: null, answerLengthSec: null };
  const first = Math.max(0, words[0].start);
  const t2s = Math.round(first * 10) / 10;
  const len = Math.max(0, Math.round((recordingSec - first) * 10) / 10);
  return { timeToStartSec: t2s, answerLengthSec: len };
}

export function formatDuration(sec: number | null | undefined) {
  if (sec === null || sec === undefined || !isFinite(sec)) return "—";
  const s = Math.round(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

/** Loose match used to check that analyzer quotes really appear in the transcript. */
export function normalizeForQuote(s: string) {
  return s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\p{L}\p{M}\p{N}' ]+/gu, " ") // any alphabet, so Hebrew quotes are checked too
    .replace(/\s+/g, " ")
    .trim();
}

export function quoteAppearsIn(quote: string, transcript: string) {
  const q = normalizeForQuote(quote);
  if (q.length < 3) return false;
  return normalizeForQuote(transcript).includes(q);
}
